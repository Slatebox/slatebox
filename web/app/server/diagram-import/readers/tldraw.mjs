// tldraw (.tldr): its records, read as they are drawn. Shapes (geo, note, text, frame) where they
// sit, a child's place added to its frame's or group's; arrows bound at both ends (binding records
// in tldraw 2 and later, start/end bindings in older files) as lines with their labels, arrowheads
// and dashes; tldraw's named colors as the colors it draws them in. One page after another, side by
// side. Pictures (an image shape and its asset's src: a data: address the file holds, or an https
// address) are photo notes where they sit (pictures.mjs); videos, embeds, bookmarks and drawings are
// left out and counted.
import { checkCounts, cleanText, readJson, refuse, safeLink, sideBySide, tint } from '../common.mjs'
import { STICKY_SHAPE } from '../../../imports/api/common/sticky-shape.mjs'
import { stickyStyle } from '../../../imports/api/common/note-look.mjs'
import { pictureTaker } from '../pictures.mjs'

// tldraw's light theme: each named color's solid shade.
export const TLDRAW_COLORS = Object.freeze({
  black: '#1d1d1d', grey: '#9fa8b2', 'light-violet': '#e085f4', violet: '#ae3ec9', blue: '#4465e9',
  'light-blue': '#4ba1f1', yellow: '#f1ac4b', orange: '#e16919', green: '#099268', 'light-green': '#4cb05e',
  'light-red': '#f87777', red: '#e03131', white: '#ffffff',
})
const GEO = {
  rectangle: 'rectangle', ellipse: 'ellipse', oval: 'ellipse', diamond: 'diamond', rhombus: 'diamond', 'rhombus-2': 'diamond',
  triangle: 'triangle', hexagon: 'hexagon', octagon: 'hexagon', pentagon: 'hexagon', star: 'star', cloud: 'ellipse',
  trapezoid: 'trapezium', 'arrow-right': 'rarrow', 'arrow-left': 'rarrow', 'arrow-up': 'rarrow', 'arrow-down': 'rarrow',
  'x-box': 'rectangle', 'check-box': 'rectangle', heart: 'ellipse',
}
const num = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback)

export function sniffTldraw(text) {
  return /^\s*\{[\s\S]{0,400}"tldrawFileFormatVersion"/.test(text)
}

/** TipTap rich text (tldraw 3) as plain lines: each paragraph a line. */
export function richTextOf(doc, depth = 0) {
  if (!doc || typeof doc !== 'object' || depth > 30) return ''
  if (doc.type === 'text') return String(doc.text ?? '')
  if (doc.type === 'hardBreak') return '\n'
  const inner = (Array.isArray(doc.content) ? doc.content : []).map((child) => richTextOf(child, depth + 1))
  const blocky = doc.type === 'doc' || doc.type === 'bulletList' || doc.type === 'orderedList'
  return inner.join(blocky ? '\n' : '')
}
const wordsOf = (props = {}) => cleanText(props.richText ? richTextOf(props.richText) : props.text)

export function readTldraw(input) {
  const file = typeof input === 'string' ? readJson(input, 'tldraw') : input
  const records = Array.isArray(file?.records) ? file.records : null
  if (!records || file.tldrawFileFormatVersion === undefined) refuse('This is not a tldraw file (.tldr): it holds no records.')
  if (records.length > 50000) refuse('The tldraw file holds more than 50,000 records; a slate holds up to 1,000 notes.', 'diagram_too_large')
  const shapes = new Map()
  const pages = []
  const bindings = []
  const assets = new Map()
  for (const record of records) {
    if (!record || typeof record !== 'object') continue
    if (record.typeName === 'shape' && typeof record.id === 'string') shapes.set(record.id, record)
    else if (record.typeName === 'asset' && typeof record.id === 'string') assets.set(record.id, record)
    else if (record.typeName === 'page') pages.push(record)
    else if (record.typeName === 'binding' && record.type === 'arrow') bindings.push(record)
  }
  pages.sort((a, b) => String(a.index ?? '').localeCompare(String(b.index ?? '')))
  // Where a shape sits on its page: its own x and y plus its parents' (frames and groups), and its page.
  const placed = new Map()
  const place = (id, depth = 0) => {
    if (placed.has(id)) return placed.get(id)
    const shape = shapes.get(id)
    if (!shape || depth > 100) return { x: 0, y: 0, page: null }
    const parent = String(shape.parentId ?? '')
    const base = parent.startsWith('shape:') ? place(parent, depth + 1) : { x: 0, y: 0, page: parent }
    const at = { x: base.x + num(shape.x), y: base.y + num(shape.y), page: base.page }
    placed.set(id, at)
    return at
  }
  // An arrow's two ends: binding records (tldraw 2+), else its own start and end (tldraw 1).
  const ends = new Map()
  for (const binding of bindings) {
    const end = ends.get(binding.fromId) || {}
    end[binding.props?.terminal === 'start' ? 'from' : 'to'] = binding.toId
    ends.set(binding.fromId, end)
  }
  const byPage = new Map()
  const pageOf = (pageId) => {
    if (!byPage.has(pageId)) byPage.set(pageId, { notes: [], lines: [] })
    return byPage.get(pageId)
  }
  const pictures = pictureTaker()
  const skipped = { media: 0, drawings: 0, loose: 0 }
  for (const shape of shapes.values()) {
    const props = shape.props || {}
    const at = place(shape.id)
    const page = pageOf(at.page)
    const solid = TLDRAW_COLORS[props.color] || TLDRAW_COLORS.black
    if (shape.type === 'geo') {
      const width = num(props.w)
      const height = num(props.h)
      if (width <= 0 || height <= 0) continue
      const filled = props.fill === 'solid' || props.fill === 'fill' || props.fill === 'pattern'
      page.notes.push({
        key: shape.id, text: wordsOf(props), shape: GEO[props.geo] || 'rectangle', x: at.x, y: at.y, width, height,
        fill: filled ? tint(solid, 0.75) : props.fill === 'semi' ? tint(solid, 0.88) : '#ffffff',
        stroke: solid, color: '#1d1d1d', ...(safeLink(props.url) && { link: safeLink(props.url) }),
      })
    } else if (shape.type === 'note') {
      const scale = num(props.scale, 1) || 1
      page.notes.push({ key: shape.id, text: wordsOf(props), shape: STICKY_SHAPE, x: at.x, y: at.y, width: 200 * scale, height: Math.max(200, num(props.growY) + 200) * scale, slateStyle: { ...stickyStyle(tint(solid, 0.55)), foregroundColor: '#1d1d1d' } })
    } else if (shape.type === 'text') {
      const text = wordsOf(props)
      if (!text) continue
      page.notes.push({ key: shape.id, text, shape: 'rectangle', x: at.x, y: at.y, width: Math.max(80, num(props.w, 0) || text.length * 11 + 20), height: 40 * Math.max(1, text.split('\n').length), textOnly: true, color: solid })
    } else if (shape.type === 'frame') {
      const width = num(props.w)
      const height = num(props.h)
      if (width <= 0 || height <= 0) continue
      page.notes.push({ key: shape.id, text: cleanText(props.name) || 'Frame', shape: 'rectangle', x: at.x, y: at.y, width, height, frame: true })
    } else if (shape.type === 'arrow') {
      const end = ends.get(shape.id) || {}
      const from = end.from ?? (props.start?.type === 'binding' ? props.start.boundShapeId : null)
      const to = end.to ?? (props.end?.type === 'binding' ? props.end.boundShapeId : null)
      if (!from || !to || !shapes.has(from) || !shapes.has(to)) {
        skipped.loose += 1
        continue
      }
      const head = (value) => Boolean(value) && value !== 'none'
      page.lines.push({ from, to, label: wordsOf(props), startArrow: head(props.arrowheadStart), endArrow: props.arrowheadEnd === undefined ? true : head(props.arrowheadEnd), dashed: props.dash === 'dashed', dotted: props.dash === 'dotted' })
    } else if (shape.type === 'image') {
      const width = num(props.w)
      const height = num(props.h)
      if (width <= 0 || height <= 0) continue
      const asset = typeof props.assetId === 'string' ? assets.get(props.assetId) : null
      const src = asset?.type === 'image' && typeof asset.props?.src === 'string' ? asset.props.src : typeof props.url === 'string' ? props.url : ''
      const picture = src ? pictures.take({ src }) : pictures.leaveOut('missing')
      if (!picture.missing) page.notes.push({ key: shape.id, picture: { ...picture, ...(cleanText(props.altText) && { alt: cleanText(props.altText) }) }, text: '', x: at.x, y: at.y, width, height })
    } else if (shape.type === 'video' || shape.type === 'embed' || shape.type === 'bookmark') skipped.media += 1
    else if (shape.type === 'draw' || shape.type === 'highlight' || shape.type === 'line') skipped.drawings += 1
  }
  const order = [...pages.map((p) => p.id), ...[...byPage.keys()].filter((id) => !pages.some((p) => p.id === id))]
  const laid = sideBySide(order.filter((id) => byPage.has(id)).map((id, index) => ({ ...byPage.get(id), index, name: cleanText(pages.find((p) => p.id === id)?.name) })))
  // A line may join shapes on two pages: left out, as tldraw itself never draws one.
  const keys = new Set(laid.notes.map((n) => n.key))
  laid.lines = laid.lines.filter((line) => keys.has(line.from) && keys.has(line.to))
  checkCounts(laid.notes.length, laid.lines.length)
  const warnings = []
  warnings.push(...pictures.warnings())
  if (skipped.media) warnings.push(`${skipped.media} video${skipped.media === 1 ? ', embed or bookmark is' : 's, embeds and bookmarks are'} left out.`)
  if (skipped.drawings) warnings.push(`${skipped.drawings} drawing${skipped.drawings === 1 ? ' is' : 's are'} left out.`)
  if (skipped.loose) warnings.push(`${skipped.loose} arrow${skipped.loose === 1 ? ' not joining two shapes is' : 's not joining two shapes are'} left out: a line on a slate joins two notes.`)
  return { type: 'graph', title: cleanText(pages[0]?.name) || null, positioned: true, notes: laid.notes, lines: laid.lines, warnings }
}
