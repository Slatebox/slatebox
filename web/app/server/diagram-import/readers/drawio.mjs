// draw.io and diagrams.net (.drawio and its .xml export, compressed or not; .drawio.svg and
// .drawio.png, which carry the diagram inside the picture): shapes where they were drawn, with
// their fill, border, shadow, opacity and turn; words with their size, side, weight, font and color,
// also where they stand beside a shape or change from line to line; containers and swimlanes as
// frames with their header; edges with their width, color, labels, arrows and dashes, loose ones too;
// every page side by side. What a slate draws another way or not at all is counted and said
// (warnings). Defaults are draw.io's own (src/main/webapp/styles/default.xml, mxConstants.js, read 2026-12-30). A picture shape (shape=image) comes in as a photo
// note where it was drawn: its image= style is a data: address the file holds or an https address it
// links to (pictures.mjs). A .drawio.svg or .drawio.png is read for the diagram inside it, never as a
// picture itself.
import { inflateRawSync, inflateSync } from 'node:zlib'
import { parseXml, elements, first, textOf, localName, decodeEntities } from '../xml.mjs'
import { borderWidthFor } from '../../../imports/api/common/drawn-border.mjs'
import { offeredFont } from '../../../imports/api/common/offered-font.mjs'
import { boxOf, drawnLine, listed, num, place as onCanvas, pointAt, round, sizedNote, STROKE_LIMITS, turnedAbout, within, LARGEST, WORDS_SIDE, WRAP_ROOM } from '../drawn.mjs'
import { appendText, checkCounts, checkRoom, cleanText, color as cssColor, decodeHtml, HTML_CHARS, IMPORT_LIMITS, plainText, refuse, safeLink, sideBySide, tint, xmlBody } from '../common.mjs'
import { checkTime, IMPORT_BUDGET, inflateWithin, spendUnpacked } from '../budget.mjs'
import { pictureTaker } from '../pictures.mjs'

export const sniffDrawio = (text) => /^<(mxfile|mxGraphModel)\b/.test(xmlBody(text))
export const sniffDrawioSvg = (text) => /^\s*(<\?xml[^>]*\?>\s*)?(<!DOCTYPE[^>]*>\s*)?<svg\b[^>]*\scontent="[^"]*(mxfile|mxGraphModel)/.test(text)
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
export const isPng = (bytes) => Buffer.isBuffer(bytes) && bytes.length > 8 && bytes.subarray(0, 8).equals(PNG)


// A style has some dozens of parts; what follows the first thousand is not read.
const STYLE_PARTS = 1000
// How many shapes are asked, all together, for what a %name% in a label stands for.
const LOOKS = 2_000_000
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

// A color as draw.io writes it; its newer light-dark(a, b) is read as its light side.
const color = (value) => cssColor(/^\s*light-dark\(\s*([^,]+(?:\([^)]*\))?)\s*,/.exec(String(value ?? '').slice(0, 200))?.[1] ?? value)
const SIDES = ['top', 'left', 'bottom', 'right']
const FONTS = { helvetica: 'Arial', verdana: 'Arial', tahoma: 'Arial', garamond: 'EB Garamond', 'courier new': 'Courier Prime', 'comic sans ms': 'Indie Flower' }
const fontOf = (name) => offeredFont(name) ?? listed(FONTS, String(name ?? '').split(',')[0].replace(/['"]/g, '').trim().toLowerCase())
const X_ALIGN = { left: 'left', center: 'middle', right: 'right' }
const Y_ALIGN = { top: 'top', middle: 'middle', bottom: 'bottom' }
// Arrowheads a slate's own arrowhead stands for; any other kind is named.
const PLAIN_HEADS = new Set(['classic', 'classicthin', 'block', 'blockthin', 'open', 'openthin', 'async', 'openasync'])
// Shapes that are a plain box in draw.io too.
const BOXES = new Set(['', 'label', 'rect', 'rectangle', 'text', 'swimlane', 'table', 'tablerow', 'partialrectangle', 'ext', 'mxgraph.basic.rect', 'mxgraph.aws4.group', 'group', 'umllifeline'])
// A slate's gradient runs left to right at 0 degrees, top to bottom at 90.
const GRADIENT_ANGLE = { south: 90, north: 270, east: 0, west: 180 }
// The ends of a relation, said in the words its signs stand for.
const RELATION = { erone: '1', ermandone: '1', erzerotoone: '0..1', ermany: '*', eronetomany: '1..*', erzerotomany: '0..*' }
// How much of a hatched fill's color reaches the eye.
const HATCHED = { hachure: 0.5, zigzag: 0.5, 'zigzag-line': 0.5, 'cross-hatch': 0.3, dots: 0.3, dashed: 0.3 }
const FOLD = 30
// How far from a line the words at its end keep.
const CLEAR = 8
const LINE_HEIGHT = 1.2
// The color of a page reaches this far past what is on it, in at most so many pieces.
const PAGE_EDGE = 40
const PAGE_PIECES = 16
// What draw.io itself writes on an <object>; anything else there is the shape's own data.
const OBJECT_PARTS = new Set(['id', 'label', 'link', 'linkTarget', 'tooltip', 'placeholders', 'placeholder', 'tags'])
// The share of a letter's size between the top of its line and the top of a capital: draw.io counts it, the engine does not.
const CAP_ROOM = 0.24
// What the engine sets lines of different sizes at.
const MIXED_HEIGHT = 1.3

const shapeName = (style) => String(style.shape || '').toLowerCase()
const share = (value) => within(num(value, 100), 0, 100) / 100

// A slate takes no outline flatter than one to twenty; such a shape is drawn as a plain box.
const FLATTEST = 0.055

/** The outline of a shape the slate has no name for, at its own size; null for any other. */
function outlineOf(style, w, h) {
  if (Math.min(w, h) < FLATTEST * Math.max(w, h)) return null
  const shape = shapeName(style)
  const d = String(style.direction || 'east')
  const sized = (fallback) => Math.max(0, num(style.size, fallback))
  const path = (...points) => points.map(([x, y], k) => `${k ? 'L' : 'M'} ${round(x)} ${round(y)}`).join(' ') + ' Z'
  if (style.triangle || shape === 'triangle' || shape === 'mxgraph.basic.acute_triangle') {
    if (d === 'north') return null
    return d === 'south' ? path([0, 0], [w, 0], [w / 2, h]) : d === 'west' ? path([w, 0], [w, h], [0, h / 2]) : path([0, 0], [w, h / 2], [0, h])
  }
  if (/^(cylinder\d?|datastore|mxgraph\.flowchart\.database)$/.test(shape)) {
    const k = round(Math.min(h / 3, sized(15) || 15))
    const [up, down] = [round(-k / 3), round((7 * k) / 3)]
    return `M 0 ${k} C 0 ${up} ${w} ${up} ${w} ${k} L ${w} ${round(h - k)} C ${w} ${round(h + k / 3)} 0 ${round(h + k / 3)} 0 ${round(h - k)} Z M 0 ${k} C 0 ${down} ${w} ${down} ${w} ${k} C ${w} ${up} 0 ${up} 0 ${k} Z`
  }
  if (shape === 'document' || shape === 'mxgraph.flowchart.document') {
    const y = round(h * 0.87)
    return `M 0 0 L ${w} 0 L ${w} ${y} C ${round(w * 0.75)} ${round(h * 0.7)} ${round(w * 0.65)} ${round(h * 0.78)} ${round(w / 2)} ${y} C ${round(w * 0.35)} ${round(h * 1.04)} ${round(w * 0.15)} ${round(h * 1.04)} 0 ${y} Z`
  }
  if (style.cloud || shape === 'cloud') {
    const at = (x, y) => `${round(w * x)} ${round(h * y)}`
    return `M ${at(0.25, 0.25)} C ${at(0.05, 0.25)} ${at(0, 0.5)} ${at(0.16, 0.55)} C ${at(0, 0.66)} ${at(0.18, 0.9)} ${at(0.31, 0.8)} C ${at(0.4, 1)} ${at(0.7, 1)} ${at(0.8, 0.8)} C ${at(1, 0.8)} ${at(1, 0.6)} ${at(0.875, 0.5)} C ${at(1, 0.3)} ${at(0.8, 0.1)} ${at(0.625, 0.2)} C ${at(0.5, 0.05)} ${at(0.3, 0.05)} ${at(0.25, 0.25)} Z`
  }
  if (shape === 'step') {
    const k = Math.min(w * 0.9, style.fixedSize === '1' ? sized(20) : w * sized(0.2))
    return path([0, 0], [w - k, 0], [w, h / 2], [w - k, h], [0, h], [k, h / 2])
  }
  const fold = Math.min(w, h, sized(FOLD))
  if (shape === 'note' || shape === 'note2') return path([0, 0], [w - fold, 0], [w, fold], [w, h], [0, h])
  if (shape === 'card') return path([fold, 0], [w, 0], [w, h], [0, h], [0, fold])
  return null
}

// draw.io's flowchart signs a slate has a shape for.
const FLOWCHART = { decision: 'diamond', start_1: 'ellipse', start_2: 'ellipse', on_page_reference: 'ellipse', terminator: 'roundedrectangle', data: 'parallelogram', preparation: 'hexagon', process: 'rectangle' }
// What stands for a shape of draw.io's own when the file says how lines meet it (a BPMN event is met as a circle).
const MET = { ellipseperimeter: 'ellipse', rhombusperimeter: 'diamond', hexagonperimeter2: 'hexagon' }

/** The slate's shape for a draw.io one; known: false when a plain box stands for it, met: true when only its outline does. */
function drawioShape(style) {
  const shape = shapeName(style)
  const is = (name) => ({ name, known: true })
  if (style.ellipse || shape === 'ellipse' || shape === 'doubleellipse' || style.perimeter === 'ellipsePerimeter' && !shape) return is(style.aspect === 'fixed' ? 'circle' : 'ellipse')
  if (style.rhombus || shape === 'rhombus') return is('diamond')
  if (style.triangle || shape === 'triangle') return is('triangle')
  if (style.hexagon || shape === 'hexagon') return is('hexagon')
  if (shape === 'parallelogram' || style.parallelogram) return is('parallelogram')
  if (shape === 'trapezoid' || style.trapezoid) return is('trapezium')
  if (shape === 'singlearrow' || shape === 'flexarrow') return { name: 'rarrow', known: !style.direction || style.direction === 'east' }
  if (shape === 'mxgraph.basic.star' || style.star) return is('star')
  const sign = shape.startsWith('mxgraph.flowchart.') ? listed(FLOWCHART, shape.slice(18)) : undefined
  if (sign) return is(sign)
  const known = BOXES.has(shape)
  const met = known ? undefined : listed(MET, String(style.perimeter ?? '').toLowerCase())
  if (met) return { name: met === 'ellipse' && style.aspect === 'fixed' ? 'circle' : met, known: true, met: true }
  return { name: style.rounded === '1' ? 'roundedrectangle' : 'rectangle', known }
}

const LOOK_TAGS = /^(font|span|b|strong|i|em|u|a|div|p|li|ul|ol|h[1-6]|td|th)$/
const OWN_LINE = /^(div|p|li|ul|ol|h[1-6]|tr|table|hr)$/
const FONT_SIZES = [0, 10, 13, 16, 18, 24, 32, 48]
const HEADINGS = { h1: 2, h2: 1.5, h3: 1.17, h4: 1, h5: 0.83, h6: 0.67 }

/**
 * An HTML label's lines, each with the look of its first word (its size, ink, weight, side), empty ones too:
 * [{ text, look, mixed }]. base is how the label looks before its HTML says anything.
 * One pass over the text; tags are only looked at, never kept.
 */
function styledLines(value, base, tabs = false) {
  const html = String(value ?? '').slice(0, HTML_CHARS)
  const lower = html.toLowerCase()
  const lines = []
  // The line being written; said once it holds a word (a bullet alone is none).
  let line = { text: '', look: base, mixed: false, said: false }
  const open = [{ name: '', look: base }]
  const next = (always) => {
    if (!always && !line.said) return
    lines.push(line)
    line = { text: '', look: open.at(-1).look, mixed: false, said: false }
  }
  const words = (raw) => {
    // draw.io shows a line feed in an HTML label as a line break.
    for (const [k, part] of raw.replace(/\r\n?/g, '\n').split('\n').entries()) {
      if (k) next(true)
      const text = decodeHtml(part).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(tabs ? / +/g : /[ \t]+/g, ' ').replace(/\u00a0/g, ' ')
      if (!text) continue
      const { look } = open.at(-1)
      if (!text.trim()) { if (line.text) line.text += text; continue }
      if (!line.said) line.look = look
      else if (['fontSize', 'color', 'heavy', 'italic'].some((key) => line.look[key] !== look[key])) line.mixed = true
      line.text += text
      line.said = true
    }
  }
  let at = 0
  while (at < html.length) {
    const start = html.indexOf('<', at)
    const end = start < 0 ? -1 : html.indexOf('>', start)
    if (end < 0) { words(html.slice(at)); break }
    if (start > at) words(html.slice(at, start))
    at = end + 1
    const tag = /^<(\/?)([a-z][a-z0-9]*)/i.exec(html.slice(start, start + 20))
    if (!tag) continue
    const name = tag[2].toLowerCase()
    if (!tag[1] && (name === 'script' || name === 'style')) {
      const close = lower.indexOf(`</${name}`, at)
      const closed = close < 0 ? -1 : html.indexOf('>', close)
      at = closed < 0 ? html.length : closed + 1
      continue
    }
    if (name === 'br') { next(true); continue }
    if (OWN_LINE.test(name)) next(false)
    if (tag[1]) {
      if (/^t[dh]$/.test(name) && line.text) line.text += ' '
      const opened = LOOK_TAGS.test(name) ? open.findLastIndex((one) => one.name === name) : -1
      if (opened > 0) open.length = opened
      if (!line.text) line.look = open.at(-1).look
      continue
    }
    if (!LOOK_TAGS.test(name) || open.length > 100) continue
    const inside = html.slice(start, Math.min(end, start + 2000))
    const css = /\sstyle\s*=\s*("[^"]*"|'[^']*')/i.exec(inside)?.[1] ?? ''
    const size = /font-size\s*:\s*([\d.]+)\s*(px|pt)?/i.exec(css)
    const step = name === 'font' ? Number(/\ssize\s*=\s*["']?([1-7])\b/i.exec(inside)?.[1]) : 0
    const above = open.at(-1).look
    const px = size && Number(size[1]) > 0 ? Number(size[1]) * (size[2]?.toLowerCase() === 'pt' ? 4 / 3 : 1) : step ? FONT_SIZES[step] : HEADINGS[name] ? above.fontSize * HEADINGS[name] : 0
    const ink = color(/(?:^|[;"'\s])color\s*:\s*([^;"']+)/i.exec(css)?.[1] ?? /\scolor\s*=\s*["']?([^"'\s>]+)/i.exec(inside)?.[1])
    const weight = /font-weight\s*:\s*(bold|normal|[1-9]00)/i.exec(css)?.[1]
    const side = /text-align\s*:\s*(left|center|right)/i.exec(css)?.[1]?.toLowerCase()
    open.push({ name, look: {
      ...above,
      ...(px && { fontSize: within(round(px), 1, 500) }),
      ...(ink && { color: ink }),
      ...(weight ? { heavy: /bold|[6-9]00/i.test(weight) } : /^(b|strong|th|h[1-6])$/.test(name) && { heavy: true }),
      ...((name === 'i' || name === 'em' || /font-style\s*:\s*italic/i.test(css)) && { italic: true }),
      ...(side && { side }),
      ...(name === 'ul' && { bullet: true }),
      ...(name === 'ol' && { bullet: false }),
    } })
    if (!line.text) line.look = open.at(-1).look
    if (name === 'li') line.text = above.bullet === false ? '- ' : '\u2022 '
  }
  next(false)
  // At most one empty line in a row, none at either end.
  const kept = []
  for (const one of lines) {
    const text = !one.said ? '' : one.text.trimEnd().replace(/^ +/, '')
    if (text || (kept.length && kept.at(-1).text)) kept.push({ ...one, text })
  }
  while (kept.length && !kept.at(-1).text) kept.pop()
  return kept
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

// draw.io's dotted patterns are dashes one unit long (dashPattern=1 2, 1 4 ...).
const dotted = (style) => /^\s*1(\s|$)/.test(String(style.dashPattern ?? ''))

// ours: Slatebox's own file, whose boxes and tabs are taken as they were written, and whose words say no size of their own.
function drawioPage(model, page, told, pictures, ours = false) {
  const root = first(model, 'root')
  if (!root) return { notes: [], lines: [], strokes: [] }
  // Cells, each possibly wrapped in <UserObject> or <object> carrying the label.
  const cells = []
  for (const child of elements(root)) {
    const name = localName(child.name)
    if (name === 'mxCell') cells.push({ cell: child, label: child.attrs.value })
    else if (name === 'UserObject' || name === 'object') {
      const inner = first(child, 'mxCell')
      if (inner) cells.push({ cell: { ...inner, attrs: { ...inner.attrs, id: child.attrs.id } }, label: child.attrs.label ?? inner.attrs.value, link: child.attrs.link, said: child.attrs })
    }
  }
  const byId = new Map(cells.map((c) => [c.cell.attrs.id, c]))
  // Each cell's style is read once.
  const styleOf = (entry) => { if (!entry) return {}; entry.style ??= styleMap(entry.cell.attrs.style); return entry.style }
  const geometry = (cell) => {
    const g = first(cell, 'mxGeometry')
    if (!g) return null
    const spots = {}
    for (const point of elements(g, 'mxPoint')) if (point.attrs.as) spots[point.attrs.as] = { x: num(point.attrs.x), y: num(point.attrs.y) }
    const way = elements(g, 'Array').find((list) => list.attrs.as === 'points')
    return { x: num(g.attrs.x), y: num(g.attrs.y), width: num(g.attrs.width), height: num(g.attrs.height), relative: g.attrs.relative === '1', spots, way: way ? elements(way, 'mxPoint').slice(0, 2000).map((p) => ({ x: num(p.attrs.x), y: num(p.attrs.y) })) : [] }
  }
  // A vertex inside a container is placed relative to it: add every vertex parent's offset.
  const absolute = new Map()
  const place = (id, depth = 0) => {
    if (absolute.has(id)) return absolute.get(id)
    const entry = byId.get(id)
    if (!entry || entry.cell.attrs.vertex !== '1' || depth > 100) return { x: 0, y: 0 }
    const g = geometry(entry.cell) || { x: 0, y: 0 }
    const parent = place(entry.cell.attrs.parent, depth + 1)
    // A shape fixed to another's side is placed by shares of that one's size, and an offset.
    const up = g.relative ? byId.get(entry.cell.attrs.parent) : null
    const on = up ? geometry(up.cell) : null
    const at = on ? { x: parent.x + g.x * on.width + (g.spots.offset?.x ?? 0), y: parent.y + g.y * on.height + (g.spots.offset?.y ?? 0) } : { x: g.x + parent.x, y: g.y + parent.y }
    at.x = onCanvas(at.x)
    at.y = onCanvas(at.y)
    absolute.set(id, at)
    return at
  }
  // What is hidden in draw.io (a layer, a shape, what a closed container holds) stays out, as it did there.
  const hidden = (id, depth = 0) => {
    const entry = byId.get(id)
    if (!entry || depth > 100) return false
    if (entry.cell.attrs.visible === '0') return true
    const above = byId.get(entry.cell.attrs.parent)
    return above ? above.cell.attrs.collapsed === '1' || hidden(entry.cell.attrs.parent, depth + 1) : false
  }
  // The outermost plain group a shape is in: what is grouped moves together.
  const groupOf = (id) => {
    let group
    for (let above = byId.get(id)?.cell.attrs.parent, depth = 0; above && byId.has(above) && depth < 100; above = byId.get(above).cell.attrs.parent, depth += 1)
      if (/^\s*group\s*(;|$)|(^|;)\s*shape=table\s*(;|$)/.test(String(byId.get(above).cell.attrs.style || ''))) group = `${page}:${above}`
    return group ? { group } : {}
  }
  // The fill of the lane a shape stands in (fillColor=swimlane).
  const laneFill = (id, depth = 0) => {
    const entry = byId.get(id)
    if (!entry || depth > 100) return undefined
    const style = styleOf(entry)
    return style.swimlane || shapeName(style) === 'swimlane' ? style.fillColor : laneFill(entry.cell.attrs.parent, depth + 1)
  }
  // The table a row or a cell belongs to.
  const tableOf = (id) => {
    for (let one = byId.get(id), depth = 0; one && depth < 4; one = byId.get(one.cell.attrs.parent), depth += 1) if (shapeName(styleOf(one)) === 'table') return one.cell.attrs.id
    return undefined
  }
  // The lifeline a shape is, or stands on: messages between lifelines keep the height they were drawn at.
  const lifeOf = (id) => {
    for (let one = byId.get(id), depth = 0; one && depth < 10; one = byId.get(one.cell.attrs.parent), depth += 1) if (shapeName(styleOf(one)) === 'umllifeline') return one.cell.attrs.id
    return undefined
  }
  const message = (a, style, way, spots) => {
    const ends = [a.source, a.target].map((id, k) => {
      const box = id ? boxAt(id) : null
      const said = k ? style.entryY : style.exitY
      return { box, line: lifeOf(id) === id && id !== undefined, y: box && said !== undefined ? box.y + within(num(said), 0, 1) * box.height : box ? undefined : spots[k]?.y, x: box ? undefined : spots[k]?.x }
    })
    const near = [way[0], way.at(-1)]
    const height = (k) => ends[k].y ?? near[k]?.y ?? ends[1 - k].y ?? (ends[k].line ? spots[k]?.y : undefined)
    const heights = [0, 1].map((k) => height(k) ?? (ends[k].line && !ends[1 - k].line && ends[1 - k].box ? ends[1 - k].box.y + ends[1 - k].box.height / 2 : ends[k].box ? ends[k].box.y + ends[k].box.height / 2 : 0))
    const middle = (k) => (ends[k].box ? ends[k].box.x + ends[k].box.width / 2 : (ends[k].x ?? 0))
    return [0, 1].map((k) => {
      const toward = near[k]?.x ?? middle(1 - k)
      const x = !ends[k].box || ends[k].line ? middle(k) : toward < middle(k) ? ends[k].box.x : ends[k].box.x + ends[k].box.width
      return { x: onCanvas(x), y: onCanvas(heights[k]) }
    })
  }
  const boxAt = (id) => { const entry = byId.get(id); const g = entry && geometry(entry.cell); return g ? { ...place(id), width: g.width, height: g.height } : null }
  // Where the canvas lets a line meet the shape at one of its ends, which way it leaves, and whether it climbs from there.
  const endOf = ({ sides, far, look }, atEnd) => {
    const [mine, other] = atEnd ? [1, 0] : [0, 1]
    const spot = (k) => (sides[k] ? boxAt(sides[k]) : { ...(far[k] ?? { x: 0, y: 0 }), width: 0, height: 0 })
    const [box, to] = [spot(mine), spot(other)]
    const [a, b] = [box, to].map((one) => ({ x: one.x + one.width / 2, y: one.y + one.height / 2 }))
    const [dx, dy] = [b.x - a.x, b.y - a.y]
    // It leaves by the side with the wider gap, from that side's middle; a line of right angles runs straight between the two middles where both sides reach.
    const flat = Math.abs(dx) - (box.width + to.width) / 2 >= Math.abs(dy) - (box.height + to.height) / 2
    const between = (low, long, low2, long2, own, half) => (look.lineType === 'orthogonal' && half >= Math.max(low, low2) && half <= Math.min(low + long, low2 + long2) ? half : own)
    const point = flat
      ? { x: dx < 0 ? box.x : box.x + box.width, y: between(box.y, box.height, to.y, to.height, a.y, (a.y + b.y) / 2) }
      : { x: between(box.x, box.width, to.x, to.width, a.x, (a.x + b.x) / 2), y: dy < 0 ? box.y : box.y + box.height }
    const straight = look.lineType !== 'orthogonal'
    return { point: { x: onCanvas(point.x), y: onCanvas(point.y) }, out: flat ? { x: dx < 0 ? -1 : 1, y: 0 } : { x: 0, y: dy < 0 ? -1 : 1 }, climbs: straight && (flat ? dy < -1 : dx > 1), gap: flat ? Math.abs(dx) - (box.width + to.width) / 2 : Math.abs(dy) - (box.height + to.height) / 2 }
  }
  const notes = []
  const lines = []
  const strokes = []
  // A page's own color (white and none are a slate's own) and what else a page may hold.
  const ground = color(model.attrs.background)
  const board = ground && !/^#fff(fff)?$/i.test(ground) ? ground : null
  if (/src/.test(String(model.attrs.backgroundImage ?? '').slice(0, 100))) told.pagePictures += 1
  const formulas = model.attrs.math === '1'
  const pen = (stroke) => {
    if (told.strokes >= IMPORT_LIMITS.notes || told.points + stroke.points.length > STROKE_LIMITS.all) {
      told.crowded += 1
      return
    }
    told.strokes += 1
    told.points += stroke.points.length
    strokes.push(stroke)
  }
  const edgeLabels = new Map()
  // The shapes lines join: a group with no words is still drawn (as a frame) when a line ends on it.
  const loose = []
  const standing = (id) => {
    const entry = byId.get(id)
    if (!entry || entry.cell.attrs.vertex !== '1' || hidden(id) || byId.get(entry.cell.attrs.parent)?.cell.attrs.edge === '1') return false
    const g = geometry(entry.cell)
    const style = styleOf(entry)
    if (!g || g.width <= 0 || g.height <= 0 || style.line || shapeName(style) === 'line') return false
    return !(style.text && (!style.fillColor || style.fillColor === 'none') && (!style.strokeColor || style.strokeColor === 'none')) || Boolean(words(entry.label, style))
  }
  const ends = new Set()
  for (const { cell } of cells) if (cell.attrs.edge === '1') for (const end of [cell.attrs.source, cell.attrs.target]) if (end) ends.add(end)
  // %name% in a label stands for what the shape, or one it is in, says under that name (draw.io's placeholders).
  const names = new Set() // (a name nothing in the file says is not looked for)
  for (const { said } of cells) for (const name of Object.keys(said ?? {})) names.add(name)
  let looks = 0
  for (const entry of cells) {
    if (entry.said?.placeholders !== '1' || !String(entry.label ?? '').includes('%')) continue
    checkTime()
    const label = String(entry.label).slice(0, HTML_CHARS)
    const known = new Map()
    const valueOf = (name) => {
      if (name === 'label' || name === 'placeholders') return undefined
      for (let one = entry, depth = 0; one && depth < 100; one = byId.get(one.cell.attrs.parent), depth += 1) {
        if (++looks > LOOKS) refuse('The diagram has too many placeholders in its labels. Split it into smaller diagrams.', 'diagram_too_large')
        const value = one.said ? listed(one.said, name) : undefined
        if (value !== undefined) { (one.used ??= new Set()).add(name); return String(value).slice(0, 1000) }
      }
      return undefined
    }
    // A short label may name a long value many times over: it is filled to a label's most, and what it grew by counts as unpacked.
    let filled = ''
    let at = 0
    for (const { 0: whole, 1: name, index } of label.matchAll(/%([^%<>{}\s]{1,100})%/g)) {
      if (!names.has(name)) continue
      if (filled.length >= HTML_CHARS) break
      if (!known.has(name)) known.set(name, valueOf(name))
      filled += label.slice(at, index) + (known.get(name) ?? whole)
      at = index + whole.length
    }
    entry.label = (filled + label.slice(at)).slice(0, HTML_CHARS)
    spendUnpacked(Math.max(0, entry.label.length - label.length))
  }
  // A label is HTML when its style says html=1; otherwise it is plain text, "<" and all.
  const words = (value, style) => (style.html === '1' ? plainText(value) : cleanText(value))
  // How a cell's words look: draw.io's own defaults, its style, then what its HTML says line by line.
  const wordsLook = (style, label, base) => {
    const bits = num(style.fontStyle, base.bold ? 1 : 0)
    const start = { fontSize: within(round(num(style.fontSize, base.size) || base.size), 1, 500), color: color(style.fontColor) ?? '#000000', heavy: Boolean(bits & 1), italic: Boolean(bits & 2) }
    const all = style.html === '1' ? styledLines(label, start, ours) : cleanText(label).split('\n').map((line) => ({ text: line, look: start }))
    // The engine gives an empty line no height once the lines of a note look different, so the next would lie over the last: such a note goes without them.
    const plain = all.every((line) => ['fontSize', 'color', 'heavy'].every((key) => line.look[key] === all[0].look[key]))
    const drawn = plain ? all : all.filter((line) => line.text)
    const text = drawn.map((line) => line.text).join('\n').slice(0, IMPORT_LIMITS.textChars)
    const lead = drawn[0]?.look ?? start
    if (text && (bits & 12 || (style.html === '1' && /<(u|s|strike)\b|text-decoration\s*:\s*(underline|line-through)/i.test(String(label ?? '').slice(0, HTML_CHARS))))) told.ruled += 1
    if (drawn.some((line) => line.mixed || (line.text && line.look.italic !== lead.italic))) told.mixed += 1
    const font = fontOf(style.fontFamily ?? 'Helvetica')
    if (!font && text) told.fonts.add(String(style.fontFamily).split(',')[0].replace(/[^\w .-]/g, '').slice(0, 40))
    // A line that looks as the note does says nothing of its own.
    const each = drawn.slice(0, 100).map(({ look }) => {
      const own = { ...(look.fontSize !== lead.fontSize && { fontSize: look.fontSize }), ...(look.color !== lead.color && { color: look.color }), ...(look.heavy !== lead.heavy && { weight: look.heavy ? 'bold' : 'normal' }) }
      return Object.keys(own).length ? own : null
    })
    const sides = new Set(drawn.filter((line) => line.text).map((line) => line.look.side))
    const seen = share(style.opacity) * share(style.textOpacity)
    return {
      text,
      ink: lead.color,
      size: lead.fontSize,
      side: sides.size === 1 ? [...sides][0] : undefined,
      tall: drawn.reduce((sum, line) => sum + line.look.fontSize * (plain ? LINE_HEIGHT : MIXED_HEIGHT), 0),
      long: drawn.reduce((most, line) => Math.max(most, line.text.length * line.look.fontSize * (line.look.heavy ? 0.6 : 0.55)), 0),
      look: {
        ...(!(ours && style.fontSize === undefined) && { fontSize: lead.fontSize, lineHeight: LINE_HEIGHT }),
        ...(!(ours && style.fontFamily === undefined) && { fontFamily: font ?? 'Arial' }),
        ...(lead.heavy && { fontWeight: 700 }),
        ...(lead.italic && { fontStyle: 'italic' }),
        ...(each.some(Boolean) && { textLines: each }),
        ...(seen < 1 && { textOpacity: round(seen) }),
      },
    }
  }
  // What a shape or line holds that a slate has no place for is counted, and said once.
  const leftOut = ({ said, used, label, link }, style) => {
    if (said?.tooltip?.trim()) told.tips += 1
    if (said && Object.entries(said).some(([name, value]) => !OBJECT_PARTS.has(name) && value && !used?.has(name))) told.data += 1
    if (link?.trim() && !safeLink(link)) told[/^\s*data:page\//.test(link) ? 'pageLinks' : 'otherLinks'] += 1
    const text = String(label ?? '').slice(0, HTML_CHARS)
    if (style.html === '1') {
      told.htmlLinks += text.match(/<a\s/gi)?.length ?? 0
      told.htmlPictures += text.match(/<img\s/gi)?.length ?? 0
    }
    if (formulas && /\$\$|\\\(|`/.test(text)) told.formulas += 1
  }
  for (const [k, entry] of cells.entries()) {
    // Stopped at a slate's limits here, not after a page many times past them is drawn.
    if (k % 64 === 0) checkTime()
    checkRoom(notes.length + strokes.length, lines.length)
    const { cell, label, link } = entry
    const a = cell.attrs
    const style = styleOf(entry)
    if ((a.vertex === '1' || a.edge === '1') && hidden(a.id)) {
      told.hidden += 1
      continue
    }
    if (!ours && (a.vertex === '1' || a.edge === '1')) leftOut(entry, style)
    if (a.vertex === '1') {
      const parent = byId.get(a.parent)
      const g = geometry(cell)
      // A label sitting on a line (a vertex whose parent is an edge) is that line's label.
      if (parent?.cell.attrs.edge === '1') {
        const own = wordsLook(style, label, { size: 11 })
        if (own.text) {
          told.lineLabels += 1
          if (told.lineLabels > IMPORT_LIMITS.lines) refuse(`The diagram's lines hold more than ${IMPORT_LIMITS.lines.toLocaleString('en-US')} labels, the most a slate takes. Split it into smaller diagrams.`, 'diagram_too_large')
          const before = edgeLabels.get(a.parent) ?? []
          before.push({ ...own, stands: style.verticalAlign, bare: style.labelBackgroundColor === 'none', at: num(g?.x), off: num(g?.y), aside: g?.spots.offset ?? { x: 0, y: 0 } })
          edgeLabels.set(a.parent, before)
        }
        continue
      }
      if (!g || g.width <= 0 || g.height <= 0) continue
      const at = place(a.id)
      const shape = shapeName(style)
      const width = Math.min(4e5, g.width)
      // A lifeline is its name's box, and a line down from it.
      const life = shape === 'umllifeline'
      const height = life ? within(num(style.size, 40), 1, Math.min(4e5, g.height)) : Math.min(4e5, g.height)
      const table = shape === 'table'
      const lane = Boolean(style.swimlane) || shape === 'swimlane' || (table && num(style.startSize) > 0)
      const flat = Boolean(style.text)
      const inside = wordsLook(style, label, { size: 12, bold: lane && !table })
      const text = inside.text
      const key = `${page}:${a.id}`
      const group = groupOf(a.id)
      const turn = num(style.rotation) % 360
      const noFill = style.fillColor === 'none' || ((flat || style.group) && !style.fillColor)
      // A box with only some of its sides drawn (a table's cell): those sides are drawn as lines of their own.
      const ink = (value) => color(value === 'inherit' ? styleOf(parent).strokeColor : value)
      const partial = /^(partialrectangle|tablerow|tablecell)$/.test(shape) && SIDES.some((side) => style[side] === '0')
      const noLine = style.strokeColor === 'none' || ((flat || style.group) && !style.strokeColor) || partial
      const across = inside.side ?? String(style.align || (flat ? 'left' : 'center'))
      // The room draw.io keeps between a side and the words.
      const [room, roomLeft, roomRight, roomTop, roomBottom] = [num(style.spacing, 2), num(style.spacingLeft), num(style.spacingRight), num(style.spacingTop), num(style.spacingBottom)].map((px) => within(px, -5000, 5000))
      const down = String(style.verticalAlign || (flat || style.group || lane ? 'top' : 'middle'))
      const web = safeLink(link)
      const isPicture = shape === 'image' || /^\s*image\s*(;|$)/.test(String(a.style || ''))
      const besides = isPicture && style.verticalLabelPosition === undefined && style.labelPosition === undefined ? 'bottom' : ['top', 'bottom'].includes(style.verticalLabelPosition) ? style.verticalLabelPosition : ['left', 'right'].includes(style.labelPosition) ? style.labelPosition : null
      // Words that stand under, over or beside their shape are words of their own there, grouped with it.
      const beside = (box) => {
        if (!text || !besides) return group
        const wide = Math.max(style.whiteSpace === 'wrap' ? box.width : 0, inside.long * 1.1) + WRAP_ROOM
        const tall = Math.max(30, inside.tall * 1.1 + WRAP_ROOM)
        const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
        const gap = roomTop - roomBottom
        const x = besides === 'left' ? box.x - wide : besides === 'right' ? box.x + box.width : middle.x - wide / 2 + (roomLeft - roomRight) / 2
        const y = besides === 'top' ? box.y - tall + 4 : besides === 'bottom' ? box.y + box.height - 4 + Math.max(0, gap) : middle.y - tall / 2
        const own = group.group ? group : { group: key }
        words2.push({ key: `${key}:words`, text, shape: 'rectangle', x, y, width: wide, height: tall, textOnly: true, color: inside.ink, look: { ...inside.look, textXAlign: besides === 'left' ? 'right' : besides === 'right' ? 'left' : 'middle', textYAlign: besides === 'top' ? 'bottom' : besides === 'bottom' ? 'top' : 'middle' }, ...own })
        return own
      }
      const words2 = []
      // A picture (shape=image, or a style that starts "image;"): a photo note its size, or left out and named.
      if (isPicture) {
        const picture = pictures.take({ src: imageOf(a.style, style) })
        const box = sizedNote({ x: at.x, y: at.y, width, height }, told)
        if (picture.missing) {
          // Its words stay; where lines end on it, an empty box holds its place, so they stay too.
          const holds = ends.has(a.id)
          const own = beside(box)
          if (holds) notes.push({ key, text: '', shape: 'roundedrectangle', ...box, fill: '#ffffff', stroke: '#9aa8ba', look: { borderWidth: 1 }, ...(words2.length ? own : group) })
          notes.push(...words2.map((one) => (holds ? one : { ...one, group: undefined, ...group })))
          continue
        }
        if (web) told.links += 1
        const own = beside(box)
        notes.push({ key, picture: { ...picture, ...(text && { alt: text }) }, text: '', ...box, look: { ...(turn && { rotationAngle: turn }), ...(share(style.opacity) < 1 && { opacity: share(style.opacity) }) }, ...own }, ...words2)
        continue
      }
      if (typeof style.image === 'string' && style.image) told.boxPictures += 1
      // A line on its own (a divider in a class): drawn with the pen where it stood.
      if (style.line || shape === 'line') {
        const upright = /^(north|south)$/.test(String(style.direction))
        const middle = { x: at.x + width / 2, y: at.y + height / 2 }
        const ends = upright ? [{ x: middle.x, y: at.y }, { x: middle.x, y: at.y + height }] : [{ x: at.x, y: middle.y }, { x: at.x + width, y: middle.y }]
        if (!noLine) {
          const points = drawnLine(ends.map((p) => turnedAbout(p, middle, (turn * Math.PI) / 180)), false, false)
          pen({ key, points, box: boxOf(points), color: color(style.strokeColor) ?? '#000000', size: within(num(style.strokeWidth, 4), 1, 64), ...group })
        }
        if (text) {
          beside({ x: at.x, y: at.y, width, height })
          if (words2.length) notes.push(...words2.map((one) => ({ ...one, ...group })))
          else notes.push({ key: `${key}:words`, text, shape: 'rectangle', x: at.x, y: at.y, width: Math.max(width, inside.long * 1.1 + WRAP_ROOM), height: Math.max(30, inside.tall + WRAP_ROOM), textOnly: true, color: inside.ink, look: { ...inside.look, textXAlign: listed(X_ALIGN, across) ?? 'middle', textYAlign: 'middle' }, ...group })
        }
        continue
      }
      const frame = lane || table || style.container === '1' || Boolean(style.group)
      const sidesOf = (names) => {
        if (style.strokeColor === 'none') return
        const [x, y, right, bottom] = [at.x, at.y, at.x + width, at.y + height]
        const lines = { top: [{ x, y }, { x: right, y }], bottom: [{ x, y: bottom }, { x: right, y: bottom }], left: [{ x, y }, { x, y: bottom }], right: [{ x: right, y }, { x: right, y: bottom }] }
        for (const name of names) {
          const points = drawnLine(lines[name], false, false)
          pen({ key: `${key}:${name}`, points, box: boxOf(points), color: ink(style.strokeColor) ?? '#000000', size: within(num(style.strokeWidth, 1), 1, 64), ...group })
        }
      }
      if (life && style.strokeColor !== 'none' && g.height > height) {
        const points = drawnLine([{ x: at.x + width / 2, y: at.y + height }, { x: at.x + width / 2, y: at.y + Math.min(4e5, g.height) }], false, false)
        pen({ key: `${key}:life`, points, box: boxOf(points), color: ink(style.strokeColor) ?? '#000000', size: within(num(style.strokeWidth, 1), 1, 64), ...group })
        told.lifelines += 1
      }
      if (partial) sidesOf(SIDES.filter((side) => style[side] !== '0'))
      // A table draws the lines between its rows and between its columns itself.
      const above = byId.get(a.parent)
      const [mine, theirs] = [shape, styleOf(above)]
      if (/^(tablerow|partialrectangle)$/.test(mine) && shapeName(theirs) === 'table' && theirs.rowLines !== '0' && place(a.parent).y + (geometry(above.cell)?.height ?? 0) - at.y - height > 1 && style.bottom !== '1') sidesOf(['bottom'])
      const over = /^(tablerow|partialrectangle)$/.test(shapeName(theirs)) ? byId.get(above.cell.attrs.parent) : null
      if (over && shapeName(styleOf(over)) === 'table' && styleOf(over).columnLines !== '0' && g.x + width < (geometry(above.cell)?.width ?? 0) - 1 && style.right !== '1') sidesOf(['right'])
      if ((style.group || partial) && noFill && noLine && !text && !ends.has(a.id)) continue
      const isText = flat && noFill && noLine
      if (isText && !text) continue
      // A note's own size (sizedNote), which its outline is drawn at.
      const { width: wide, height: tall } = sizedNote({ x: 0, y: 0, width, height }, { small: 0, large: 0 })
      // The canvas stretches a plain rectangle's border with its shape: a long thin bar without words is drawn by its own outline, so its border is even.
      const bar = !frame && !text && !noLine && !style.shape && !outlineOf(style, wide, tall) && Math.max(wide / tall, tall / wide) > 2.5 && Math.min(wide, tall) >= FLATTEST * Math.max(wide, tall) && drawioShape(style).name === 'rectangle'
      const outline = frame ? null : bar ? `M 0 0 L ${round(wide)} 0 L ${round(wide)} ${round(tall)} L 0 ${round(tall)} Z` : outlineOf(style, wide, tall)
      const { name, known, met } = frame ? { name: style.rounded === '1' ? 'roundedrectangle' : 'rectangle', known: true } : drawioShape(style)
      if (!outline && !known) told.boxed += 1
      if (!outline && met) told.met += 1
      if (style.sketch === '1' || style.comic === '1') told.sketched += 1
      const stroke = color(style.strokeColor) ?? '#000000'
      const lineWide = within(num(style.strokeWidth, 1), 0, 64)
      const dash = style.dashed === '1' ? (dotted(style) ? 'dotted' : 'dashed') : null
      const seen = share(style.opacity)
      let box = { x: at.x, y: at.y, width, height }
      if (isText && !ours) {
        // The note is wider than the words by the room the engine keeps beside them, and grows away from the side they are set to.
        const wide = (style.whiteSpace === 'wrap' ? width : Math.max(width, inside.long)) * (style.whiteSpace === 'wrap' ? 1 : 1.1) + WRAP_ROOM
        const tall = Math.max(height, inside.tall + WRAP_ROOM, 30)
        const x = across === 'right' ? at.x + width - 2 + WORDS_SIDE - wide - roomRight : across === 'center' ? at.x + (width - wide) / 2 : at.x + 2 - WORDS_SIDE + roomLeft
        const y = down === 'middle' ? at.y + (height - tall) / 2 : down === 'bottom' ? at.y + height - tall : at.y + roomTop + Math.max(0, room + CAP_ROOM * inside.size - WORDS_SIDE)
        const own = turnedAbout({ x: x + wide / 2, y: y + tall / 2 }, { x: at.x + width / 2, y: at.y + height / 2 }, (turn * Math.PI) / 180)
        box = { x: own.x - wide / 2, y: own.y - tall / 2, width: wide, height: tall }
      }
      box = sizedNote(box, told)
      const own = besides && text ? beside(box) : group
      const sideways = lane && style.horizontal === '0'
      const long = sideways ? box.width : box.height
      const header = lane ? within(num(style.startSize, 23), 0, long) : 0
      // A lane named down its side: the name is a note of its own there, turned as draw.io turns it.
      if (sideways && text) {
        const tall = Math.max(20, header, inside.tall)
        words2.push({ key: `${key}:words`, text, shape: 'rectangle', x: box.x + header / 2 - box.height / 2, y: box.y + box.height / 2 - tall / 2, width: box.height, height: tall, textOnly: true, color: inside.ink, look: { ...inside.look, textXAlign: 'middle', textYAlign: 'middle', rotationAngle: 270 }, ...(group.group ? group : { group: key }) })
      }
      // Words with more room beside them than a note keeps, too long for one line there, are a note of their own in that room, so they wrap where they did.
      const [clearX, clearY] = [box.width - 2 * room - roomLeft - roomRight, box.height - 2 * room - roomTop - roomBottom]
      const apart = Boolean(text) && own === group && !isText && !lane && 2 * room + roomLeft + roomRight > 24 && inside.long * 1.05 > clearX && clearX > 40
      if (apart) {
        const tall = Math.max(clearY, inside.tall) + WRAP_ROOM
        words2.push({ key: `${key}:words`, text, shape: 'rectangle', x: box.x + room + roomLeft - WORDS_SIDE, y: box.y + room + roomTop - WORDS_SIDE, width: clearX + WRAP_ROOM, height: tall, textOnly: true, color: inside.ink, look: { ...inside.look, textXAlign: listed(X_ALIGN, across) ?? 'middle', textYAlign: listed(Y_ALIGN, down) ?? 'middle' }, ...(group.group ? group : { group: key }) })
      }
      const shown = own === group && !sideways && !apart ? text : ''
      // One line of large words fills its shape in draw.io; with less air over and under it, the shape need not grow here either.
      if (shown && !isText && !text.includes('\n') && inside.tall + WRAP_ROOM > box.height) inside.look.lineHeight = within(round((box.height - WRAP_ROOM) / inside.size), 0.8, LINE_HEIGHT)
      const flatPaper = noFill ? null : (color(style.fillColor === 'swimlane' ? laneFill(a.parent) : style.fillColor === 'inherit' ? styleOf(parent).fillColor : style.fillColor) ?? '#ffffff')
      // Hand-drawn hatching becomes a plain fill as light as it looks.
      const hatch = style.sketch === '1' && style.fillColor ? listed(HATCHED, style.fillStyle ?? 'hachure') : undefined
      const paper = hatch && flatPaper ? tint(flatPaper, hatch) : flatPaper
      const body = lane ? (color(style.swimlaneFillColor) ?? (style.swimlaneFillColor === 'none' || !style.swimlaneFillColor ? null : '#ffffff')) : paper
      const second = !lane && paper && style.gradientColor !== 'none' ? color(style.gradientColor) : undefined
      const under = body ?? (isText || board || notes.length <= IMPORT_LIMITS.notes && notes.some((other) => !other.textOnly && box.x < other.x + other.width && other.x < box.x + box.width && box.y < other.y + other.height && other.y < box.y + box.height) ? 'transparent' : '#ffffff')
      const banded = lane && paper && header > 0 && header < long
      const below = under === 'transparent' ? { color: '#ffffff', opacity: 0 } : { color: under }
      const edge = banded ? Math.round((header / long) * 1e4) / 1e4 : 0
      const middleX = across === 'center' ? (roomLeft - roomRight) / 2 : across === 'right' ? WORDS_SIDE - room - roomRight : room - WORDS_SIDE + roomLeft
      const middleY = banded && !sideways ? Math.max(0, (header - inside.tall) / 2 + CAP_ROOM * inside.size - WORDS_SIDE) : down === 'middle' ? (roomTop - roomBottom) / 2 : down === 'bottom' ? -roomBottom - Math.max(0, room - WORDS_SIDE) : roomTop + Math.max(0, room + CAP_ROOM * inside.size - WORDS_SIDE)
      // The engine sets words in the calm upper half of a page with a wavy foot; draw.io in the middle of what is above the wave.
      const lower = outline && /document$/.test(shape) && down === 'middle' ? box.height * 0.17 : 0
      if (style.shadow === '1' && noFill && noLine) told.shadows += 1
      notes.push({
        key,
        text: shown,
        shape: name,
        ...(outline && { outline }),
        ...box,
        fill: under,
        stroke,
        color: inside.ink,
        ...((noLine || !lineWide) && { noBorder: true }),
        ...(isText && { textOnly: true }),
        ...(frame && { frame: true, frameShape: name }),
        // What stands on a lifeline covers it.
        ...(!life && !frame && lifeOf(a.parent) && { over: true }),
        ...(web && { link: web }),
        look: {
          // The engine clips a plain rectangle's border to its inner half, but not under a shadow.
          ...(noLine || !lineWide ? { borderWidth: 0 } : { borderWidth: borderWidthFor(style.shadow === '1' && !noFill && !outline && name === 'rectangle' ? lineWide / 2 : lineWide, outline ? 'custom' : name, box.width, box.height) }),
          ...(dash && !noLine && { borderStyle: dash }),
          ...(seen * share(style.fillOpacity) < 1 && !isText && { opacity: round(seen * share(style.fillOpacity)) }),
          ...(share(style.strokeOpacity) < 1 && !noLine && { borderOpacity: round(seen * share(style.strokeOpacity)) }),
          ...(turn && { rotationAngle: turn }),
          ...inside.look,
          textXAlign: listed(X_ALIGN, across) ?? 'middle',
          textYAlign: banded ? 'top' : (listed(Y_ALIGN, down) ?? 'middle'),
          ...(!isText && (middleX || middleY || lower) && shown && { textOffset: { x: round(middleX), y: round(middleY + lower) } }),
          ...(style.shadow === '1' && !noFill && { elevation: 'e2' }),
          ...(banded && { fillGradient: { type: 'linear', angle: sideways ? 0 : 90, stops: [{ offset: 0, color: paper }, { offset: edge, color: paper }, { offset: edge, ...below }, { offset: 1, ...below }] } }),
          ...(second && { fillGradient: { type: 'linear', angle: listed(GRADIENT_ANGLE, style.gradientDirection) ?? 90, stops: [{ offset: 0, color: paper }, { offset: 1, color: second }] } }),
        },
        ...((sideways || apart) && words2.length && !group.group ? { group: key } : own),
      }, ...words2)
    } else if (a.edge === '1') {
      const g = geometry(cell) ?? { x: 0, y: 0, spots: {}, way: [] }
      const look = wordsLook(style, label, { size: 11 })
      const end = (id) => (id && standing(id) ? `${page}:${id}` : null)
      // Two tables one above the other: a line from row to row would cross the rows between them, so it joins the tables.
      const [boxA, boxB] = [boxAt(a.source), boxAt(a.target)]
      const [tableA, tableB] = [tableOf(a.source), tableOf(a.target)]
      const stacked = boxA && boxB && (tableA || tableB) && tableA !== tableB && boxA.x < boxB.x + boxB.width && boxB.x < boxA.x + boxA.width
      const [source, target] = stacked ? [tableA ?? a.source, tableB ?? a.target] : [a.source, a.target]
      if (stacked) told.tables += 1
      const [from, to] = [end(source), end(target)]
      const above = place(a.parent)
      const spot = (point) => (point ? { x: onCanvas(point.x + above.x), y: onCanvas(point.y + above.y) } : null)
      const middleOf = (id) => { const other = byId.get(id); const box = other && geometry(other.cell); const where = box && place(id); return where ? { x: onCanvas(where.x + box.width / 2), y: onCanvas(where.y + box.height / 2) } : null }
      const onLife = Boolean(lifeOf(a.source) || lifeOf(a.target))
      const [first, last] = onLife ? message(a, style, g.way.map(spot), [spot(g.spots.sourcePoint), spot(g.spots.targetPoint)]) : [middleOf(a.source) ?? spot(g.spots.sourcePoint), middleOf(a.target) ?? spot(g.spots.targetPoint)]
      const startArrow = Boolean(style.startArrow && style.startArrow !== 'none')
      const endArrow = style.endArrow !== 'none'
      const ink = color(style.strokeColor) ?? '#000000'
      const wide = within(num(style.strokeWidth, 1), 0.1, 64)
      const plain = (kind, filled) => PLAIN_HEADS.has(String(kind).toLowerCase()) && !(filled === '0' && /^block/i.test(String(kind)))
      const unseen = style.strokeColor === 'none'
      if (style.sketch === '1' || style.comic === '1') told.sketched += 1
      if (safeLink(link)) told.links += 1
      const heads = (startArrow && !plain(style.startArrow, style.startFill) ? 1 : 0) + (endArrow && !plain(style.endArrow ?? 'classic', style.endFill) ? 1 : 0)
      if (!onLife && (from && to || (from && last) || (to && first))) {
        const back = !from
        const signs = [style.startArrow, style.endArrow].map((kind) => listed(RELATION, String(kind ?? '').toLowerCase()))
        const signed = signs.map((said, k) => said && { ...wordsLook({}, said, { size: 11 }), at: k ? 1 : -1, off: 0, aside: { x: 0, y: 0 }, end: true }).filter(Boolean)
        told.signs += signed.length
        told.heads += heads - signed.length
        const [first1, last1] = [startArrow && !signs[0], endArrow && !signs[1]]
        if (g.way.length) told.bends += 1
        lines.push({
          key: a.id,
          from: back ? to : from,
          ...(from && to ? { to } : { toPoint: back ? first : last }),
          back,
          own: { ...look, stands: style.verticalAlign, bare: style.labelBackgroundColor === 'none', at: g.x, off: g.y, aside: g.spots.offset ?? { x: 0, y: 0 } },
          sides: [from ? source : null, to ? target : null],
          far: [first, last],
          signed,
          startArrow: back ? last1 : first1,
          endArrow: back ? first1 : last1,
          // draw.io's dotted patterns are dashes one unit long (dashPattern=1 2, 1 4 ...).
          ...(style.dashed === '1' && dotted(style) ? { dotted: true } : { dashed: style.dashed === '1' }),
          look: {
            lineColor: ink,
            lineWidth: wide,
            lineType: style.curved === '1' ? 'bezier' : style.edgeStyle && style.edgeStyle !== 'none' ? 'orthogonal' : 'straight',
            // (a line drawn in no color joins its two shapes all the same, and its words are seen)
            ...((unseen || share(style.opacity) < 1) && { lineOpacity: unseen ? 0 : share(style.opacity) }),
          },
        })
        continue
      }
      if (unseen) { told.unseen += 1; continue }
      if (!first || !last) {
        told.nowhere += 1
        continue
      }
      // A line on no shape at either end: drawn with the pen along its own way.
      const path = [first, ...g.way.map(spot), last]
      const points = drawnLine(path, startArrow, endArrow)
      pen({ key: `${page}:${a.id}`, points, box: boxOf(points), color: ink, size: Math.max(1, wide), ...(share(style.opacity) < 1 && { opacity: share(style.opacity) }), ...groupOf(a.id) })
      told.loose += 1
      told.heads += heads
      if (style.dashed === '1') told.looseDashed += 1
      loose.push({ id: a.id, path, own: { ...look, stands: style.verticalAlign, bare: style.labelBackgroundColor === 'none', at: g.x, off: g.y, aside: g.spots.offset ?? { x: 0, y: 0 } } })
    }
  }
  // Words of a line that stand on their own: as wide as they are, with paper under them where the line runs through.
  const standAlone = (key, label, x, y, side, onLine) => {
    const [wide, tall] = [label.long * 1.05 + WRAP_ROOM, Math.max(20, label.tall + WRAP_ROOM)]
    const box = { x: side === 'left' ? x : side === 'right' ? x - wide : x - wide / 2, y: y - tall / 2, width: wide, height: tall }
    return { key, text: label.text, shape: 'rectangle', ...box, over: true, ...(onLine ? { fill: board ?? '#ffffff', noBorder: true } : { textOnly: true }), color: label.ink, look: { ...label.look, ...(onLine && { borderWidth: 0 }), textXAlign: side ?? 'middle', textYAlign: 'middle' } }
  }
  const labelled = (own, id) => [...(own.text ? [own] : []), ...(edgeLabels.get(id) ?? [])]
  for (const { id, path, own } of loose) {
    for (const [k, label] of labelled(own, id).entries()) {
      // Where draw.io puts it: along the line, then off to its side.
      const share = within((label.at + 1) / 2, 0, 1)
      const [before, spot, after] = [pointAt(path, Math.max(0, share - 0.01)), pointAt(path, share), pointAt(path, Math.min(1, share + 0.01))]
      const long = Math.hypot(after.x - before.x, after.y - before.y) || 1
      const x = onCanvas(spot.x + (label.off * (after.y - before.y)) / long + label.aside.x)
      // Words aligned to the bottom stand over that point, to the top under it.
      const lift = (label.stands === 'bottom' ? -1 : label.stands === 'top' ? 1 : 0) * (label.tall / 2 + 2)
      const y = onCanvas(spot.y - (label.off * (after.x - before.x)) / long + label.aside.y + lift)
      // Paper under them only where the line runs through them, and not where the file asks for none.
      const [dx, dy] = [(after.x - before.x) / long, (after.y - before.y) / long]
      const crossed = !label.bare && Math.abs(dx * (y - spot.y) - dy * (x - spot.x)) < (Math.abs(dx) * label.tall + Math.abs(dy) * label.long) / 2
      notes.push(standAlone(`${page}:${id}:words${k || ''}`, label, x, y, undefined, crossed))
    }
  }
  for (const line of lines) {
    const labels = [...labelled(line.own, line.key), ...line.signed]
    // One label, or those near the middle, are the line's own words; others at its ends (a relation's 1 and 0..*) stand beside them.
    const near = labels.reduce((least, one) => Math.min(least, one.end ? 9 : Math.abs(one.at)), 9)
    const inMiddle = (one) => Math.abs(one.at) === near || Math.abs(one.at) < 0.5
    const middle = labels.filter(inMiddle)
    const nths = [0, 0]
    checkTime()
    for (const [k, label] of labels.entries()) {
      if (inMiddle(label)) continue
      checkRoom(notes.length + strokes.length, 0)
      const atEnd = label.at > 0
      const { point, out, climbs, gap } = endOf(line, atEnd)
      const nth = nths[Number(atEnd)]
      nths[Number(atEnd)] += 1
      // Beside the line, on the side it does not slope to; a second one at the same end on the other, as is the far end's where the two would meet.
      const turned = (nth % 2 === 1) !== (atEnd && !out.x && gap < label.tall * 2.5)
      const other = turned === climbs ? -1 : 1
      const apart = Math.floor(nth / 2) * label.tall
      const key = `${page}:${line.key}:end${k}`
      const note = out.x
        ? standAlone(key, label, point.x + out.x * 2, point.y, out.x > 0 ? 'left' : 'right')
        : standAlone(key, label, point.x - other * CLEAR, point.y + out.y * (label.tall / 2 + 3 + apart), other < 0 ? 'left' : 'right')
      // The words sit at the near edge of a note that itself keeps clear of the line, so the line does not walk around it.
      if (out.x) {
        note.y = point.y + other * (note.height / 2 + CLEAR + apart) - note.height / 2
        note.look.textYAlign = other < 0 ? 'bottom' : 'top'
      }
      notes.push(note)
      if (!label.end) told.ends += 1
    }
    if (middle.length) {
      const [lead] = middle
      line.label = middle.reduce((text, one) => appendText(text, one.text, ' '), '')
      if (lead.look.fontSize) line.look.labelFontSize = within(lead.size, 8, 72)
      if (middle.length > 1) told.together += 1
      const at = within((lead.at + 1) / 2, 0.05, 0.95)
      if (at !== 0.5) line.look.labelPosition = round(line.back ? 1 - at : at)
      if (middle.some(({ ink, look }) => ink !== '#000000' || look.fontWeight || look.fontStyle || (look.fontFamily ?? 'Arial') !== 'Arial')) told.lineWords += 1
    }
    for (const key of ['own', 'signed', 'sides', 'far', 'back']) delete line[key]
  }
  // Two lines between the same shapes, one each way, lie on each other: their words stand nearer to where each begins.
  const ways = new Set(lines.filter((line) => line.to && line.label).map((line) => `${line.from}\n${line.to}`))
  for (const line of lines) if (line.to && line.label && line.from !== line.to && line.look.labelPosition === undefined && ways.has(`${line.to}\n${line.from}`)) line.look.labelPosition = 0.3
  // The page's color lies behind all of it, in pieces where the page is larger than a note may be.
  if (board && (notes.length || strokes.length)) {
    const { x, y, width, height } = boxOf([...notes, ...strokes.map((stroke) => stroke.box)].flatMap((one) => [[one.x, one.y], [one.x + one.width, one.y + one.height]]))
    const [wide, tall] = [width + 2 * PAGE_EDGE, height + 2 * PAGE_EDGE]
    const [across, down] = [Math.ceil(wide / LARGEST), Math.ceil(tall / LARGEST)]
    if (across * down > PAGE_PIECES) told.pageColors += 1
    else for (let k = 0; k < across * down; k += 1) {
      const [column, row] = [k % across, Math.floor(k / across)]
      notes.push({ key: `${page}:paper${k || ''}`, text: '', shape: 'rectangle', x: x - PAGE_EDGE + (column * wide) / across, y: y - PAGE_EDGE + (row * tall) / down, width: wide / across, height: tall / down, fill: board, noBorder: true, frame: true, frameShape: 'rectangle', look: { borderWidth: 0 } })
    }
  }
  return { notes, lines, strokes }
}

export function parseDrawio(text) {
  const doc = parseXml(text)
  const name = localName(doc.name)
  const pages = name === 'mxfile' ? elements(doc, 'diagram') : name === 'mxGraphModel' ? [{ attrs: { name: '' }, children: [doc] }] : null
  if (!pages) refuse('This is not a draw.io diagram (no <mxfile> or <mxGraphModel>).')
  if (!pages.length) refuse('The draw.io file holds no pages.')
  if (pages.length > IMPORT_BUDGET.pages) refuse(`The draw.io file has ${pages.length} pages; Slatebox imports up to ${IMPORT_BUDGET.pages}. Split it into smaller files.`, 'diagram_too_large')
  const warnings = []
  const told = { small: 0, large: 0, strokes: 0, points: 0, crowded: 0, hidden: 0, ruled: 0, mixed: 0, fonts: new Set(), links: 0, boxed: 0, sketched: 0, ends: 0, signs: 0, tables: 0, lifelines: 0, shadows: 0, unseen: 0, heads: 0, bends: 0, nowhere: 0, together: 0, loose: 0, looseDashed: 0, lineWords: 0, lineLabels: 0, met: 0, tips: 0, data: 0, pageLinks: 0, otherLinks: 0, htmlLinks: 0, htmlPictures: 0, boxPictures: 0, pagePictures: 0, pageColors: 0, formulas: 0 }
  const pictures = pictureTaker()
  const drawnPages = []
  let notes = 0
  let lines = 0
  pages.forEach((page, k) => {
    checkTime()
    const model = diagramModel(page)
    if (!model) return
    const drawn = drawioPage(model, k, told, pictures, doc.attrs?.host === 'Slatebox')
    // Counted page by page, so a file far past a slate's limits stops at the page that crosses them.
    notes += drawn.notes.length + drawn.strokes.length
    lines += drawn.lines.length
    checkCounts(notes, lines)
    drawnPages.push({ index: k, name: pages.length > 1 ? cleanText(page.attrs.name) : undefined, notes: drawn.notes, lines: drawn.lines, strokes: drawn.strokes })
  })
  // Pages side by side, each from its own left edge, under its name.
  const placed = sideBySide(drawnPages)
  checkCounts(placed.notes.length, placed.lines.length)
  warnings.push(...pictures.warnings())
  const say = (n, one, many, rest) => n && warnings.push(`${n.toLocaleString('en-US')} ${n === 1 ? one : many} ${rest}`)
  say(told.hidden, 'hidden thing is', 'hidden things are', 'left out, as draw.io does not show them.')
  say(told.nowhere, 'line with a loose end that has no place is', 'lines with a loose end that has no place are', 'left out.')
  say(told.unseen, 'line without a color is', 'lines without a color are', 'left out.')
  say(told.crowded, 'loose line is', 'loose lines are', 'left out: the drawing holds more than a slate takes.')
  say(told.boxed, "shape of draw.io's own is", "shapes of draw.io's own are", 'drawn as a plain box.')
  say(told.met, "shape of draw.io's own is", "shapes of draw.io's own are", 'drawn by its outline alone.'.replace('its', told.met === 1 ? 'its' : 'their'))
  say(told.heads, 'arrowhead of another kind is', 'arrowheads of another kind are', 'drawn as a plain arrowhead.')
  say(told.bends, 'line with bends of its own takes', 'lines with bends of their own take', "Slatebox's own way between the two ends.")
  say(told.lifelines, 'lifeline is', 'lifelines are', 'drawn as a box with a whole line under it.')
  say(told.loose, 'line that joins no shapes or runs between lifelines is', 'lines that join no shapes or run between lifelines are', `drawn with the pen: ${told.loose === 1 ? 'it does' : 'they do'} not follow a shape you move${told.looseDashed ? `, and dashes there become a whole line (${told.looseDashed})` : ''}.`)
  say(told.lineWords, "line's words keep", "lines' words keep", "their size, but take a slate's own font and color.")
  say(told.tables, 'line between rows of two tables joins', 'lines between rows of two tables join', 'the tables themselves.')
  say(told.signs, 'end of a relation is', 'ends of relations are', 'written in words (1, 0..1, 1..*, 0..*) beside the line.')
  say(told.ends, 'label at the end of a line stands', 'labels at the ends of lines stand', `beside ${told.ends === 1 ? 'it' : 'them'} as words of ${told.ends === 1 ? 'its' : 'their'} own: ${told.ends === 1 ? 'it does' : 'they do'} not follow a shape you move.`)
  say(told.together, 'line with several labels shows', 'lines with several labels show', 'them together.')
  say(told.mixed, 'text with more than one look in a line takes', 'texts with more than one look in a line take', "each line's first.")
  say(told.ruled, 'underlined or struck text is', 'underlined or struck texts are', 'written without the line.')
  if (told.fonts.size) warnings.push(`Words in ${[...told.fonts].slice(0, 3).join(', ')}${told.fonts.size > 3 ? ' and other fonts' : ''} are set in Arial.`)
  say(told.shadows, 'shadow without a shape is', 'shadows without a shape are', 'left out.')
  say(told.links, 'link is', 'links are', 'left out: here a shape or words can hold one, a line or a picture can not.')
  const left = [
    [told.tips, 'tooltip', 'tooltips'],
    [told.data, "shape's own data", "shapes' own data"],
    [told.pageLinks, 'link to another page', 'links to other pages'],
    [told.otherLinks, 'link that is no web address', 'links that are no web addresses'],
    [told.htmlLinks, 'link inside a text', 'links inside texts'],
    [told.htmlPictures, 'picture inside a text', 'pictures inside texts'],
    [told.boxPictures, 'picture inside a box', 'pictures inside boxes'],
    [told.pagePictures, "page's background picture", "pages' background pictures"],
    [told.pageColors, 'color of a very large page', 'colors of very large pages'],
  ].filter(([n]) => n).map(([n, one, many]) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`)
  if (left.length) warnings.push(`Left out, as they have no place here yet: ${left.join(', ')}.`)
  say(told.formulas, 'text with a formula is', 'texts with a formula are', 'written as typed, not set as a formula.')
  say(told.sketched, 'hand-drawn outline is', 'hand-drawn outlines are', 'drawn clean.')
  say(told.small, 'thing smaller than 20 pixels is', 'things smaller than 20 pixels are', 'drawn 20 pixels large.')
  say(told.large, 'thing larger than 5,000 pixels is', 'things larger than 5,000 pixels are', 'drawn 5,000 pixels large.')
  return { type: 'graph', title: cleanText(pages[0].attrs?.name) || null, notes: placed.notes, lines: placed.lines, strokes: placed.strokes, warnings, positioned: true }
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
