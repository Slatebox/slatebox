// Excalidraw (.excalidraw, its JSON, or the scene an excalidraw.com share link holds, decrypted in
// the browser): shapes where they were drawn, with their fill, border and words; arrows bound at
// both ends as lines with their labels, arrowheads and dashes; frames as frames. Pictures and
// free-hand strokes are left out and counted: a slate is notes and lines, never a picture.
import { appendText, checkCounts, color, cleanText, readJson, refuse, safeLink, textOn } from '../common.mjs'

const SHAPES = { rectangle: 'rectangle', ellipse: 'ellipse', diamond: 'diamond' }
const num = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback)
const fill = (value) => (value && value !== 'transparent' ? color(value) : undefined)

export function sniffExcalidraw(text) {
  return /^\s*\{[\s\S]{0,200}"type"\s*:\s*"excalidraw(\/clipboard)?"/.test(text)
}

/** A scene ({ type: 'excalidraw', elements }) or its JSON → the graph model. */
export function readExcalidraw(input) {
  const scene = typeof input === 'string' ? readJson(input, 'Excalidraw') : input
  const elements = Array.isArray(scene) ? scene : Array.isArray(scene?.elements) ? scene.elements : null
  if (!elements) refuse('This is not an Excalidraw drawing: it holds no elements. Export it from Excalidraw as a .excalidraw file.')
  const live = elements.filter((el) => el && typeof el === 'object' && typeof el.type === 'string' && !el.isDeleted)
  if (live.length > 20000) refuse('The drawing holds more than 20,000 elements; a slate holds up to 1,000 notes.', 'diagram_too_large')
  const byId = new Map(live.map((el) => [String(el.id), el]))
  // Words bound to a shape or an arrow (containerId), by the element they sit in.
  const bound = new Map()
  for (const el of live) {
    if (el.type !== 'text' || !el.containerId) continue
    const text = cleanText(el.originalText ?? el.text)
    if (text) bound.set(String(el.containerId), appendText(bound.get(String(el.containerId)), text))
  }
  const notes = []
  const lines = []
  const skipped = { pictures: 0, strokes: 0, loose: 0 }
  for (const el of live) {
    const id = String(el.id)
    const x = num(el.x)
    const y = num(el.y)
    const width = Math.abs(num(el.width))
    const height = Math.abs(num(el.height))
    if (SHAPES[el.type]) {
      if (width <= 0 || height <= 0) continue
      const background = fill(el.backgroundColor)
      const stroke = color(el.strokeColor)
      const rounded = el.type === 'rectangle' && el.roundness
      const words = bound.get(id) ?? cleanText(el.label?.text)
      notes.push({
        key: id,
        text: words || '',
        shape: rounded ? 'roundedrectangle' : SHAPES[el.type],
        x, y, width, height,
        fill: background ?? '#ffffff',
        stroke,
        color: background ? textOn(background) : stroke && stroke !== '#1e1e1e' ? stroke : '#1e1e1e',
        ...(safeLink(el.link) && { link: safeLink(el.link) }),
      })
    } else if (el.type === 'frame' || el.type === 'magicframe') {
      if (width <= 0 || height <= 0) continue
      notes.push({ key: id, text: cleanText(el.name) || 'Frame', shape: 'rectangle', x, y, width, height, frame: true })
    } else if (el.type === 'text' && !el.containerId) {
      const text = cleanText(el.originalText ?? el.text)
      if (!text) continue
      notes.push({ key: id, text, shape: 'rectangle', x, y, width: Math.max(width, 40), height: Math.max(height, 30), textOnly: true, color: color(el.strokeColor) })
    } else if (el.type === 'arrow' || el.type === 'line') {
      const from = el.startBinding?.elementId != null ? String(el.startBinding.elementId) : null
      const to = el.endBinding?.elementId != null ? String(el.endBinding.elementId) : null
      if (!from || !to || !byId.has(from) || !byId.has(to)) {
        skipped.loose += 1
        continue
      }
      const arrowhead = (value) => value !== null && value !== undefined && value !== 'none'
      lines.push({
        from,
        to,
        label: bound.get(id) ?? cleanText(el.label?.text),
        startArrow: arrowhead(el.startArrowhead),
        // An Excalidraw line has no arrowheads unless one is set; an arrow's end defaults to one.
        endArrow: el.type === 'arrow' ? el.endArrowhead !== null && el.endArrowhead !== 'none' : arrowhead(el.endArrowhead),
        dashed: el.strokeStyle === 'dashed',
        dotted: el.strokeStyle === 'dotted',
      })
    } else if (el.type === 'image' || el.type === 'embeddable' || el.type === 'iframe') skipped.pictures += 1
    else if (el.type === 'freedraw') skipped.strokes += 1
  }
  checkCounts(notes.length, lines.length)
  const warnings = []
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`
  if (skipped.pictures) warnings.push(`${count(skipped.pictures, 'picture is', 'pictures are')} left out: a slate is notes and lines.`)
  if (skipped.strokes) warnings.push(`${count(skipped.strokes, 'free-hand stroke is', 'free-hand strokes are')} left out.`)
  if (skipped.loose) warnings.push(`${count(skipped.loose, 'arrow not joining two shapes is', 'arrows not joining two shapes are')} left out: a line on a slate joins two notes.`)
  return { type: 'graph', title: null, positioned: true, notes, lines, warnings }
}
