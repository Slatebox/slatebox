// A Miro board, as its REST API (v2) gives it: items (sticky notes, shapes, text, cards, frames)
// where they sit, with their colors and words, and connectors as lines with their captions, ends
// and dashes. An image is a photo note where it sits: its picture is fetched as the person from
// Miro's API (its imageUrl on api.miro.com) when the import stores it (pictures.mjs settlePictures,
// the Miro connection's fetchLink). A document or embed with a title becomes a note naming it. Pure:
// the items and connectors in, the graph model out (the fetching is the Miro connection's,
// enterprise/server/miro).
import { checkCounts, color, plainText, safeLink, textOn } from '../common.mjs'
import { STICKY_SHAPE } from '../../../imports/api/common/sticky-shape.mjs'
import { stickyStyle } from '../../../imports/api/common/note-look.mjs'
import { pictureTaker } from '../pictures.mjs'

/** An image's address on Miro's own API (fetched with the person's Miro token), or null. */
export function miroImageResource(value) {
  try {
    const url = new URL(String(value ?? ''))
    return url.protocol === 'https:' && url.hostname === 'api.miro.com' && /^\/v2\/boards\/[A-Za-z0-9_\-=%]{6,96}\/resources\/images\/[A-Za-z0-9_-]{1,64}$/.test(url.pathname) ? url : null
  } catch {
    return null
  }
}

// Miro's named sticky note colors, as Miro draws them.
export const MIRO_STICKY_COLORS = Object.freeze({
  gray: '#f5f6f8', light_yellow: '#fff9b1', yellow: '#f5d128', orange: '#ff9d48', light_green: '#d5f692', green: '#c9df56',
  dark_green: '#93d275', cyan: '#67c6c0', light_pink: '#ffcee0', pink: '#ea94bb', violet: '#c6a2d2', red: '#f0939d',
  light_blue: '#a6ccf5', blue: '#6cd8fa', dark_blue: '#9ea9ff', black: '#000000',
})
const SHAPES = {
  rectangle: 'rectangle', round_rectangle: 'roundedrectangle', circle: 'circle', ellipse: 'ellipse', triangle: 'triangle',
  rhombus: 'diamond', parallelogram: 'parallelogram', trapezoid: 'trapezium', pentagon: 'hexagon', hexagon: 'hexagon',
  octagon: 'hexagon', star: 'star', cloud: 'ellipse', can: 'roundedrectangle', right_arrow: 'rarrow', left_arrow: 'rarrow',
  left_right_arrow: 'rarrow', flow_chart_process: 'rectangle', flow_chart_decision: 'diamond', flow_chart_terminator: 'ellipse',
  flow_chart_connector: 'circle', flow_chart_magnetic_disk: 'roundedrectangle', flow_chart_input_output: 'parallelogram',
  flow_chart_predefined_process: 'rectangle', flow_chart_manual_input: 'trapezium', flow_chart_manual_operation: 'trapezium',
  flow_chart_preparation: 'hexagon', flow_chart_document: 'rectangle', flow_chart_online_storage: 'roundedrectangle',
  wedge_round_rectangle_callout: 'roundedrectangle', cross: 'rectangle', octagon_stop: 'hexagon',
}
const num = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback)
const NO_CAP = new Set(['none', ''])

/** A board link (https://miro.com/app/board/uXjV...=/) or a board id → the board id, or null. */
export function miroBoardId(value) {
  const text = String(value ?? '').trim()
  const link = /^https:\/\/(?:www\.)?miro\.com\/app\/board\/([A-Za-z0-9_\-=]{6,64})\/?(?:[?#].*)?$/.exec(text)
  const id = link ? link[1] : text
  return /^[A-Za-z0-9_\-=]{6,64}$/.test(id) ? id : null
}

/** { items, connectors, board? } → the graph model. */
export function readMiroBoard({ items = [], connectors = [], board = null } = {}) {
  const byId = new Map(items.filter((item) => item && item.id !== undefined).map((item) => [String(item.id), item]))
  // A child's position is from its frame's top left; the frame's own is its center on the board.
  const topLeft = (item, depth = 0) => {
    const width = num(item.geometry?.width, 0)
    const height = num(item.geometry?.height, width)
    let x = num(item.position?.x) - (item.position?.origin === 'center' || item.position?.origin === undefined ? width / 2 : 0)
    let y = num(item.position?.y) - (item.position?.origin === 'center' || item.position?.origin === undefined ? height / 2 : 0)
    const parent = item.parent?.id !== undefined ? byId.get(String(item.parent.id)) : null
    if (parent && depth < 20 && item.position?.relativeTo === 'parent_top_left') {
      const base = topLeft(parent, depth + 1)
      x += base.x
      y += base.y
    }
    return { x, y, width, height }
  }
  const notes = []
  const pictures = pictureTaker()
  const skipped = { other: 0 }
  for (const item of byId.values()) {
    const box = topLeft(item)
    const data = item.data || {}
    const style = item.style || {}
    const key = String(item.id)
    const words = plainText(data.content ?? '')
    if (item.type === 'sticky_note') {
      const fill = MIRO_STICKY_COLORS[style.fillColor] || color(style.fillColor) || MIRO_STICKY_COLORS.light_yellow
      // Slatebox's own sticky note, on the paper Miro drew it on.
      notes.push({ key, text: words, shape: STICKY_SHAPE, ...box, height: box.height || box.width, slateStyle: { ...stickyStyle(fill), foregroundColor: textOn(fill) } })
    } else if (item.type === 'shape') {
      const fill = style.fillColor && style.fillColor !== 'transparent' ? color(style.fillColor) : undefined
      notes.push({ key, text: words, shape: SHAPES[data.shape] || 'rectangle', ...box, fill: fill ?? '#ffffff', stroke: color(style.borderColor), color: color(style.color) || (fill ? textOn(fill) : '#1a1a1a') })
    } else if (item.type === 'text') {
      if (!words) continue
      notes.push({ key, text: words, shape: 'rectangle', ...box, height: box.height || 40, textOnly: true, color: color(style.color) })
    } else if (item.type === 'card' || item.type === 'app_card') {
      const text = [plainText(data.title), plainText(data.description)].filter(Boolean).join('\n')
      notes.push({ key, text, shape: 'roundedrectangle', ...box, fill: '#ffffff', stroke: color(style.cardTheme) || '#2d9bf0' })
    } else if (item.type === 'frame') {
      notes.push({ key, text: plainText(data.title) || 'Frame', shape: 'rectangle', ...box, frame: true })
    } else if (item.type === 'document' || item.type === 'embed') {
      const title = plainText(data.title || data.previewUrl || '')
      const link = safeLink(data.url || data.documentUrl)
      if (!title && !link) {
        skipped.other += 1
        continue
      }
      notes.push({ key, text: title || 'Link', shape: 'rectangle', ...box, fill: '#ffffff', ...(link && { link }) })
    } else if (item.type === 'image') {
      if (!(box.width > 0) || !(box.height > 0)) continue
      const src = typeof data.imageUrl === 'string' ? data.imageUrl : ''
      const picture = src ? pictures.take({ url: src, ...(miroImageResource(src) && { via: 'miro' }) }) : pictures.leaveOut('missing')
      const alt = plainText(data.title)
      if (!picture.missing) notes.push({ key, picture: { ...picture, ...(alt && { alt }) }, text: '', ...box })
    }
    else skipped.other += 1
  }
  const kept = new Set(notes.map((note) => note.key))
  const lines = []
  let loose = 0
  for (const connector of connectors) {
    const from = connector?.startItem?.id !== undefined ? String(connector.startItem.id) : null
    const to = connector?.endItem?.id !== undefined ? String(connector.endItem.id) : null
    if (!from || !to || !kept.has(from) || !kept.has(to)) {
      loose += 1
      continue
    }
    const style = connector.style || {}
    const label = (Array.isArray(connector.captions) ? connector.captions : []).map((c) => plainText(c?.content)).filter(Boolean).join(' ')
    lines.push({
      from, to, label,
      startArrow: !NO_CAP.has(String(style.startStrokeCap ?? 'none')),
      endArrow: !NO_CAP.has(String(style.endStrokeCap ?? 'stealth')),
      dashed: style.strokeStyle === 'dashed',
      dotted: style.strokeStyle === 'dotted',
    })
  }
  checkCounts(notes.length, lines.length)
  const warnings = []
  warnings.push(...pictures.warnings())
  if (skipped.other) warnings.push(`${skipped.other} other item${skipped.other === 1 ? ' is' : 's are'} left out.`)
  if (loose) warnings.push(`${loose} connector${loose === 1 ? ' not joining two items is' : 's not joining two items are'} left out: a line on a slate joins two notes.`)
  return { type: 'graph', title: plainText(board?.name) || null, positioned: true, notes, lines, warnings }
}
