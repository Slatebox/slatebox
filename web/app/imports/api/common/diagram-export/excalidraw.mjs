// A slate as an Excalidraw drawing (.excalidraw): each note a rectangle, ellipse or diamond where it
// is on the slate, its size, fill and border kept, its words bound inside it (Excalidraw moves and
// wraps them with it); a note in any other shape is a rectangle (warnings says how many); a text-only
// note is free text; each line an arrow bound to its two ends at both ends, with its words, arrow
// heads and dashed or dotted stroke; words and lines as large and as wide as they are drawn on the slate. Drawn clean (no hand-drawn wobble) in the plain font. The same
// slate writes the same file every time. Slatebox's Excalidraw import
// (server/diagram-import/readers/excalidraw.mjs) reads it back as the same diagram
// (scripts/diagram-export.test.mjs). Pure: no Meteor, no DOM.
import { borderPixels } from '../drawn-border.mjs'
import { diagramOf, stableNumber } from './graph.mjs'

const LINE_HEIGHT = 1.25
// Excalidraw's plain sans-serif font (1 is its hand-drawn one).
const FONT_FAMILY = 2
const INK = '#1e1e1e'
const SHAPES = { rectangle: 'rectangle', roundedrectangle: 'rectangle', ellipse: 'ellipse', circle: 'ellipse', diamond: 'diamond' }

/** The fields every Excalidraw element carries, with a seed and nonce from its id. */
function element(type, id, box, extra = {}) {
  const seed = stableNumber(`seed:${id}`) || 1
  return {
    id,
    type,
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
    angle: 0,
    strokeColor: INK,
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 2,
    strokeStyle: 'solid',
    roughness: 0,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: null,
    seed,
    version: 1,
    versionNonce: stableNumber(`nonce:${id}`) || 1,
    isDeleted: false,
    boundElements: null,
    updated: 1,
    link: null,
    locked: false,
    // Excalidraw keeps this as it is: the import knows its own file by it and takes boxes and fonts as they were.
    customData: { slatebox: true },
    ...extra,
  }
}

/** Words broken into lines that fit a width, at the font's rough average width. */
function wrap(text, width, size) {
  const perLine = Math.max(4, Math.floor(width / (size * 0.55)))
  const out = []
  for (const line of String(text).split('\n')) {
    let current = ''
    for (const word of line.split(/ +/)) {
      if (!current) current = word
      else if (`${current} ${word}`.length <= perLine) current = `${current} ${word}`
      else {
        out.push(current)
        current = word
      }
      while (current.length > perLine) {
        out.push(current.slice(0, perLine))
        current = current.slice(perLine)
      }
    }
    out.push(current)
  }
  return out
}

/**
 * A text element of the given words, centered on a point (or inside a container); with box, exactly
 * that box (a text-only note keeps its place and size, its words wrapped to its width).
 */
function textElement(id, words, center, maxWidth, { containerId = null, color = INK, align = 'center', box = null, size = 16 } = {}) {
  const lines = wrap(words, maxWidth, size)
  const width = Math.max(10, Math.round(Math.min(maxWidth, Math.max(...lines.map((l) => l.length)) * size * 0.55)))
  const height = Math.round(lines.length * size * LINE_HEIGHT)
  return element('text', id, box || { x: Math.round(center.x - width / 2), y: Math.round(center.y - height / 2), width, height }, {
    strokeColor: color,
    text: lines.join('\n'),
    originalText: words,
    fontSize: size,
    fontFamily: FONT_FAMILY,
    textAlign: align,
    verticalAlign: 'middle',
    containerId,
    autoResize: !box,
    lineHeight: LINE_HEIGHT,
  })
}

const centerOf = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 })

/** Where the line from a box's center toward a point leaves the box (an ellipse's, for an ellipse). */
function edgePoint(box, toward, ellipse) {
  const c = centerOf(box)
  const dx = toward.x - c.x
  const dy = toward.y - c.y
  if (!dx && !dy) return c
  const rx = box.width / 2
  const ry = box.height / 2
  const t = ellipse ? 1 / Math.sqrt((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry)) : Math.min(dx ? rx / Math.abs(dx) : Infinity, dy ? ry / Math.abs(dy) : Infinity)
  return { x: c.x + dx * Math.min(1, t), y: c.y + dy * Math.min(1, t) }
}

/** The slate as a .excalidraw file: { content, notes, lines, warnings }. */
export function slateToExcalidraw(slate) {
  const diagram = diagramOf(slate)
  const warnings = [...diagram.warnings]
  const elements = []
  const shapes = new Map()
  let reshaped = 0
  for (const note of diagram.notes) {
    const id = `n-${note.id}`
    if (note.textOnly && !note.frame) {
      if (!note.text) continue
      elements.push({ ...textElement(id, note.text, centerOf(note.box), note.box.width, { color: note.look.color || INK, box: note.box, size: note.fontSize }), boundElements: [] })
      shapes.set(note.id, { element: elements.at(-1), ellipse: false })
      continue
    }
    const type = SHAPES[note.shape] || 'rectangle'
    if (!SHAPES[note.shape]) reshaped += 1
    const shape = element(type, id, note.box, {
      strokeColor: note.noBorder ? 'transparent' : note.look.stroke || INK,
      backgroundColor: note.look.fill || 'transparent',
      ...(!note.noBorder && note.borderWidth > 0 && { strokeWidth: Math.round(note.borderWidth * borderPixels(note.shape, note.box.width, note.box.height) * 100) / 100 }),
      roundness: note.shape === 'roundedrectangle' ? { type: 3 } : type === 'rectangle' ? null : { type: 2 },
      boundElements: [],
      ...(note.link && { link: note.link }),
    })
    elements.push(shape)
    shapes.set(note.id, { element: shape, ellipse: type === 'ellipse' })
    if (note.text) {
      const textId = `t-${note.id}`
      // A note that holds others keeps its words at its top, out from under what it holds.
      const center = note.frame ? { x: note.box.x + note.box.width / 2, y: note.box.y + 8 + note.fontSize * LINE_HEIGHT } : centerOf(note.box)
      const words = textElement(textId, note.text, center, Math.max(20, note.box.width - 20), { containerId: id, color: note.look.color || INK, size: note.fontSize })
      if (note.frame) words.verticalAlign = 'top'
      shape.boundElements.push({ type: 'text', id: textId })
      elements.push(words)
    }
  }
  if (reshaped) warnings.push(`Excalidraw draws rectangles, ellipses and diamonds: ${reshaped} ${reshaped === 1 ? 'note in another shape is' : 'notes in other shapes are'} written as ${reshaped === 1 ? 'a rectangle' : 'rectangles'}.`)
  let written = 0
  diagram.lines.forEach((line, k) => {
    const from = shapes.get(line.from)
    const to = shapes.get(line.to)
    if (!from || !to) return
    const id = `e-${k + 1}`
    const a = edgePoint(from.element, centerOf(to.element), from.ellipse)
    const b = edgePoint(to.element, centerOf(from.element), to.ellipse)
    const start = { x: Math.round(a.x), y: Math.round(a.y) }
    const end = { x: Math.round(b.x), y: Math.round(b.y) }
    const arrow = element('arrow', id, { x: start.x, y: start.y, width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y) }, {
      strokeStyle: line.dashed ? 'dashed' : line.dotted ? 'dotted' : 'solid',
      strokeWidth: line.width,
      opacity: line.hidden ? 0 : 100,
      roundness: { type: 2 },
      boundElements: [],
      points: [
        [0, 0],
        [end.x - start.x, end.y - start.y],
      ],
      lastCommittedPoint: null,
      startBinding: { elementId: from.element.id, focus: 0, gap: 4 },
      endBinding: { elementId: to.element.id, focus: 0, gap: 4 },
      startArrowhead: line.parentArrow ? 'arrow' : null,
      endArrowhead: line.childArrow ? 'arrow' : null,
      elbowed: false,
    })
    from.element.boundElements.push({ type: 'arrow', id })
    to.element.boundElements.push({ type: 'arrow', id })
    elements.push(arrow)
    written += 1
    if (line.label) {
      const textId = `t-${id}`
      arrow.boundElements.push({ type: 'text', id: textId })
      elements.push(textElement(textId, line.label, { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }, 200, { containerId: id, size: line.labelSize }))
    }
  })
  const skipped = diagram.lines.length - written
  if (skipped) warnings.push(`${skipped} ${skipped === 1 ? 'line to or from an empty, invisible note is' : 'lines to or from empty, invisible notes are'} left out.`)
  const scene = { type: 'excalidraw', version: 2, source: 'https://slatebox.com', elements, appState: { gridSize: null, viewBackgroundColor: '#ffffff' }, files: {} }
  return { content: JSON.stringify(scene, null, 2) + '\n', notes: shapes.size, lines: written, warnings, pictures: diagram.pictures }
}
