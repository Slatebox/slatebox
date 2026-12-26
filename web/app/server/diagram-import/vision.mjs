// Picture or document to diagram: a whiteboard photo, a napkin sketch, a screenshot of a diagram, a
// PDF, a Word document or a written plan, read by the agent into the one model every reader returns
// (common.mjs), so it is drawn as every import is (graph.mjs): real notes, lines and frames.
//
// The agent answers with one forced draw_diagram call (surface vision.diagram, request and meter
// feature picture-diagram; its model is the one bound in Admin → AI control, never named here). Its
// answer is checked here, never trusted: shapes, lines and words are capped, ids must match, colors
// are colors. The checked answer is also the "draft" a plan answers with, so a person (or an agent)
// can look at the plan, then draw it without the file being read again.
//
// Pure: bytes and answers in, requests and models out. The action (actions/slate-diagram-import.mjs)
// runs the request through deps.pictureReader, inside the meter.
import { cleanText, color, refuse } from './common.mjs'
import { readZip } from './zip.mjs'
import { decodeEntities } from './xml.mjs'
import { withBudget } from './budget.mjs'
import { promptText } from '../ai-control/prompts/index.mjs'
import { textOf, toolCallOf } from '../ai-control/fixtures/answer.mjs'
import { PICTURE_SOURCES, SHAPE_ROLES, STICKY_COLOR_NAMES, STICKY_SHAPE, STICKY_SIZE, boardFrameStyle, headingSize, labelBox, labelStyle, lookOf, stickyColorOf, stickyFontFor, stickyNoteStyle, stickySideFor, titleSize } from './sticky.mjs'
import { noteSize } from '../../imports/api/common/mermaid/layout.mjs'
import { upTo } from '../../imports/api/common/mermaid/text-scan.mjs'
import { fileTooLarge, pngHoldsDrawio } from '../../imports/api/common/diagram-formats.mjs'
import { PDF_PAGES_MOST, pdfPages } from './pdf-pages.mjs'

export { pngHoldsDrawio }

export const PICTURE_FEATURE = 'picture-diagram'
export const AGENT_FORMATS = Object.freeze({ picture: 'a picture', document: 'a document' })
export const VISION_LIMITS = Object.freeze({
  bytes: 5 * 1024 * 1024,
  shapes: 150,
  lines: 300,
  questions: 3,
  shapeChars: 300,
  labelChars: 120,
  titleChars: 120,
  summaryChars: 400,
  questionChars: 200,
  instructionsChars: 1000,
  documentChars: 60000,
  idChars: 40,
  grid: 1000,
})
// A 1000-wide grid drawn at twice its size: a box a fifth of the picture wide is a 400-wide note.
const SCALE = 2
const SHAPES = Object.freeze(['rectangle', 'roundedrectangle', 'ellipse', 'circle', 'diamond', 'hexagon', 'parallelogram'])
const LAYOUTS = Object.freeze(['as drawn', 'top to bottom', 'left to right'])
// What a picture or document is when the agent does not say: a picture is a whiteboard photo (its notes stickies).
const SOURCE_OF_FORMAT = Object.freeze({ picture: 'whiteboard', document: 'document' })
const ARROWS = Object.freeze(['end', 'both', 'none'])

// The one tool the agent answers with. Its description is a prompt (tool.draw_diagram).
export const DRAW_TOOL = Object.freeze({
  name: 'draw_diagram',
  parameters: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'A short name for the diagram.' },
      summary: { type: 'string', description: 'One or two sentences: what you drew.' },
      layout: { type: 'string', enum: LAYOUTS },
      source: { type: 'string', enum: PICTURE_SOURCES, description: 'whiteboard: a photo of a whiteboard, wall, table or flip chart (sticky notes, marker writing); diagram: a screenshot or drawing of a diagram made in a tool; document: a document\'s words.' },
      shapes: {
        type: 'array',
        maxItems: VISION_LIMITS.shapes,
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            text: { type: 'string' },
            shape: { type: 'string', enum: SHAPES },
            role: { type: 'string', enum: SHAPE_ROLES, description: 'sticky: a sticky note or a card of words; frame: a box, column or area that holds other shapes; label: words written straight on the board, on no note; shape: a drawn shape of a diagram.' },
            color: { type: 'string', enum: STICKY_COLOR_NAMES, description: 'A sticky note\'s color, as the picture shows it.' },
            x: { type: 'number' }, y: { type: 'number' }, width: { type: 'number' }, height: { type: 'number' },
            fill: { type: 'string', description: 'A hex color, only when the picture shows one.' },
            frame: { type: 'boolean', description: 'true for a box that holds other shapes.' },
            in: { type: 'string', description: 'The id of the frame this shape is inside.' },
          },
          required: ['id', 'text'],
        },
      },
      lines: {
        type: 'array',
        maxItems: VISION_LIMITS.lines,
        items: {
          type: 'object',
          properties: {
            from: { type: 'string' }, to: { type: 'string' }, label: { type: 'string' },
            dashed: { type: 'boolean' }, arrow: { type: 'string', enum: ARROWS },
          },
          required: ['from', 'to'],
        },
      },
      questions: { type: 'array', maxItems: VISION_LIMITS.questions, items: { type: 'string' } },
    },
    required: ['title', 'layout', 'source', 'shapes', 'lines'],
  },
})
export const drawTool = () => ({ ...DRAW_TOOL, description: promptText('tool.draw_diagram') })

// What a file is, from its first bytes (never its name alone).
const startsWith = (bytes, text, at = 0) => bytes.length >= at + text.length && bytes.toString('latin1', at, at + text.length) === text
export const isPngBytes = (bytes) => bytes.length >= 8 && bytes.readUInt32BE(0) === 0x89504e47 && bytes.readUInt32BE(4) === 0x0d0a1a0a
const isJpeg = (bytes) => bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
const isGif = (bytes) => startsWith(bytes, 'GIF87a') || startsWith(bytes, 'GIF89a')
const isWebp = (bytes) => startsWith(bytes, 'RIFF') && startsWith(bytes, 'WEBP', 8)
const isPdf = (bytes) => startsWith(bytes, '%PDF-')
const isZip = (bytes) => bytes.length >= 4 && bytes.readUInt32LE(0) === 0x04034b50

/** The picture's media type, or null: PNG, JPEG, GIF or WebP. */
export function pictureType(bytes) {
  if (!Buffer.isBuffer(bytes)) return null
  if (isPngBytes(bytes)) return 'image/png'
  if (isJpeg(bytes)) return 'image/jpeg'
  if (isGif(bytes)) return 'image/gif'
  if (isWebp(bytes)) return 'image/webp'
  return null
}

function isDocx(bytes) {
  if (!isZip(bytes)) return false
  try {
    return readZip(bytes).has('word/document.xml')
  } catch {
    return false
  }
}

const textLike = (bytes) => {
  const head = bytes.subarray(0, 4096)
  // Text has no NUL bytes and decodes as UTF-8 without replacement characters.
  return !head.includes(0) && !bytes.toString('utf8', 0, Math.min(bytes.length, 65536)).includes('�')
}

/**
 * Whether the agent reads this file, and as what: 'picture' (a PNG, JPEG, GIF or WebP that is not
 * a draw.io PNG) or 'document' (a PDF or a Word .docx), or with format named outright 'document'
 * for a text file too (a Markdown plan read by the agent, not as an outline). null: a diagram reader
 * takes it (or no one does). Refuses a named format the bytes are not.
 */
export function agentFormatOf(bytes, given) {
  if (given === 'picture') {
    if (!pictureType(bytes)) refuse('A picture is a PNG, JPEG, GIF or WebP file.', 'diagram_unsupported')
    return 'picture'
  }
  if (given === 'document') {
    if (isPdf(bytes) || isDocx(bytes) || textLike(bytes)) return 'document'
    refuse('A document is a PDF, a Word file (.docx), or text such as Markdown.', 'diagram_unsupported')
  }
  if (given) return null
  if (pictureType(bytes)) return isPngBytes(bytes) && pngHoldsDrawio(bytes) ? null : 'picture'
  if (isPdf(bytes) || isDocx(bytes)) return 'document'
  return null
}

/** A Word document's words, a paragraph a line (headings marked with #), at most documentChars. */
export function docxText(bytes) {
  return withBudget(() => {
    let entries
    try {
      entries = readZip(bytes)
    } catch {
      return refuse('This Word file could not be opened.')
    }
    const part = entries.get('word/document.xml')
    if (!part) return refuse('This is not a Word document (.docx).', 'diagram_unsupported')
    // (up to the last paragraph that ends, and no tag holds a "<": read once from left to right)
    const xml = upTo(part().toString('utf8'), '</w:p>')
    const lines = []
    let length = 0
    const paragraph = /<w:p[\s>][\s\S]*?<\/w:p>/g
    for (let match = paragraph.exec(xml); match && length < VISION_LIMITS.documentChars; match = paragraph.exec(xml)) {
      const p = match[0]
      let words = ''
      for (const [, piece] of p.matchAll(/<w:t(?:\s[^<>]*)?>([^<]*)<\/w:t>/g)) {
        words += decodeEntities(piece)
        if (words.length > VISION_LIMITS.documentChars) break
      }
      if (!words.trim()) continue
      const heading = /<w:pStyle\s+w:val="(?:Heading|Title)(\d?)"/i.exec(p)
      const listed = /<w:numPr[\s>/]/.test(p)
      const line = heading ? `${'#'.repeat(Math.min(6, Number(heading[1]) || 1))} ${words.trim()}` : listed ? `- ${words.trim()}` : words.trim()
      lines.push(line)
      length += line.length + 1
    }
    return lines.join('\n').slice(0, VISION_LIMITS.documentChars)
  })
}

/**
 * What the agent reads: { kind: 'image', mediaType, base64 } for a picture, { kind: 'pdf', base64 }
 * for a PDF, { kind: 'text', text } for a Word document or a text file. Refuses an empty one, one larger than
 * maxBytes, and a PDF with more pages than the agent reads.
 */
export function sourceOf(format, bytes, { maxBytes = VISION_LIMITS.bytes } = {}) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) refuse('The file is empty.', 'diagram_empty')
  if (bytes.length > maxBytes) refuse(fileTooLarge(bytes.length, maxBytes), 'diagram_too_large')
  if (format === 'picture') return { kind: 'image', mediaType: pictureType(bytes), base64: bytes.toString('base64') }
  if (isPdf(bytes)) {
    const pages = pdfPages(bytes)
    if (pages > PDF_PAGES_MOST) refuse(`This PDF has ${pages.toLocaleString('en-US')} pages. The agent reads up to ${PDF_PAGES_MOST} pages at a time: save the pages that matter as a PDF of their own and import that.`, 'diagram_too_large')
    return { kind: 'pdf', base64: bytes.toString('base64') }
  }
  const text = isDocx(bytes) ? docxText(bytes) : cleanText(bytes.toString('utf8').replace(/^\uFEFF/, '')).slice(0, VISION_LIMITS.documentChars)
  if (!text.trim()) refuse('The document has no words to draw.', 'diagram_empty')
  return { kind: 'text', text }
}

/**
 * The one request: the instructions, the picture (or PDF, or the document's words, or a draft to
 * change), and the person's words apart, marked as theirs. Pure apart from promptText.
 *   source        sourceOf(...), or null when a draft is changed
 *   draft         a checked draft (draftOf) to change, or null
 *   instructions  the person's words, or ''
 */
export function readRequest({ source = null, draft = null, instructions = '' }) {
  const content = []
  if (source?.kind === 'image') {
    content.push({ type: 'image', source: { type: 'base64', media_type: source.mediaType, data: source.base64 } })
    content.push({ type: 'text', text: promptText('vision.diagram.picture', { what: 'picture' }) })
  } else if (source?.kind === 'pdf') {
    content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: source.base64 } })
    content.push({ type: 'text', text: promptText('vision.diagram.picture', { what: 'document' }) })
  } else if (source?.kind === 'text') {
    content.push({ type: 'text', text: promptText('vision.diagram.document', { document: source.text }) })
  }
  if (draft) content.push({ type: 'text', text: promptText('vision.diagram.draft', { draft: JSON.stringify(draft) }) })
  const wish = String(instructions || '').trim().slice(0, VISION_LIMITS.instructionsChars)
  if (wish) content.push({ type: 'text', text: promptText('vision.diagram.wish', { instructions: wish }) })
  return {
    system: promptText('vision.diagram.system', { maxShapes: VISION_LIMITS.shapes, maxLines: VISION_LIMITS.lines, maxQuestions: VISION_LIMITS.questions }),
    prompts: [{ role: 'user', content }],
    functions: [drawTool()],
    function_call: { name: DRAW_TOOL.name },
    // Pictures and PDFs go as file parts, which the AI SDK path sends to every provider in its own shape.
    sdkChat: true,
    allowPlainText: true,
    maxTokens: 12000,
  }
}

/** The draw_diagram input from the agent's answer, whatever shape req() gives it: a tool call (object or JSON text), or JSON in its text. */
export function readAnswer(response) {
  const json = response?.json
  const content = Array.isArray(json?.content) ? json.content : []
  const candidates = [toolCallOf(response)?.arguments, content.find((part) => part?.type === 'tool_use')?.input, json?.arguments, json, textOf(response)]
  for (const candidate of candidates) {
    let value = candidate
    if (typeof value === 'string') {
      const start = value.indexOf('{')
      const end = value.lastIndexOf('}')
      if (start < 0 || end <= start) continue
      try {
        value = JSON.parse(value.slice(start, end + 1))
      } catch {
        continue
      }
    }
    if (value && typeof value === 'object' && Array.isArray(value.shapes)) return value
  }
  return null
}

const words = (value, max) => cleanText(typeof value === 'string' ? value : '').replace(/(?<!\s)\s*\n\s*/g, max > 200 ? '\n' : ' ').slice(0, max)
const finite = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null)
const onGrid = (value) => {
  const n = finite(value)
  return n === null ? null : Math.min(VISION_LIMITS.grid * 4, Math.max(-VISION_LIMITS.grid, Math.round(n)))
}
const idOf = (value) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim().slice(0, VISION_LIMITS.idChars) : '')

/**
 * The agent's answer (or a draft sent back), checked: the shapes with an id each (repeats dropped),
 * words capped, positions on the grid, frames only where they hold something, lines only between
 * shapes that are there, roles and sticky colors only from their lists. format ('picture' or
 * 'document') says what the picture is when the answer does not (a picture: a whiteboard).
 * → the draft: { title, summary, layout, source?, shapes, lines, questions }
 */
export function draftOf(raw, { format } = {}) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.shapes)) refuse('The agent did not draw a diagram. Try again, or tell it more about what to draw.', 'diagram_empty')
  const seen = new Set()
  const shapes = []
  for (const item of raw.shapes.slice(0, VISION_LIMITS.shapes)) {
    if (!item || typeof item !== 'object') continue
    const id = idOf(item.id)
    if (!id || seen.has(id)) continue
    const frame = item.frame === true || item.role === 'frame'
    const text = words(item.text, VISION_LIMITS.shapeChars)
    if (!text && !frame) continue
    seen.add(id)
    const shape = { id, text, shape: SHAPES.includes(item.shape) ? item.shape : 'roundedrectangle' }
    for (const key of ['x', 'y', 'width', 'height']) {
      const n = onGrid(item[key])
      if (n !== null) shape[key] = key === 'width' || key === 'height' ? Math.max(1, n) : n
    }
    const fill = color(item.fill)
    if (fill) shape.fill = fill
    if (frame) shape.frame = true
    else if (SHAPE_ROLES.includes(item.role)) shape.role = item.role
    const named = String(item.color ?? '').trim().toLowerCase()
    if (STICKY_COLOR_NAMES.includes(named)) shape.color = named
    const inside = idOf(item.in)
    if (inside && inside !== id) shape.in = inside
    shapes.push(shape)
  }
  // A frame names nothing inside it, or "in" names no frame: it is a plain shape, or a plain placement.
  const frameIds = new Set(shapes.filter((s) => s.frame).map((s) => s.id))
  for (const s of shapes) if (s.in && !frameIds.has(s.in)) delete s.in
  const holding = new Set(shapes.filter((s) => s.in).map((s) => s.in))
  for (const s of shapes) if (s.frame && !holding.has(s.id) && !(s.width && s.height)) delete s.frame
  // A frame that is no frame after all, with no words, is nothing to draw.
  const kept = shapes.filter((s) => s.frame || s.text)
  const ids = new Set(kept.map((s) => s.id))
  const lines = []
  const pairs = new Set()
  for (const item of Array.isArray(raw.lines) ? raw.lines.slice(0, VISION_LIMITS.lines) : []) {
    if (!item || typeof item !== 'object') continue
    const from = idOf(item.from)
    const to = idOf(item.to)
    if (!ids.has(from) || !ids.has(to) || from === to || pairs.has(`${from}>${to}`)) continue
    pairs.add(`${from}>${to}`)
    const line = { from, to }
    const label = words(item.label, VISION_LIMITS.labelChars)
    if (label) line.label = label
    if (item.dashed === true) line.dashed = true
    if (ARROWS.includes(item.arrow) && item.arrow !== 'end') line.arrow = item.arrow
    lines.push(line)
  }
  const questions = (Array.isArray(raw.questions) ? raw.questions : []).map((q) => words(q, VISION_LIMITS.questionChars)).filter(Boolean).slice(0, VISION_LIMITS.questions)
  if (!kept.some((s) => !s.frame)) refuse('The agent found nothing to draw in it. Try a clearer picture, or tell it what to draw.', 'diagram_empty')
  const source = PICTURE_SOURCES.includes(raw.source) ? raw.source : SOURCE_OF_FORMAT[format]
  return {
    title: words(raw.title, VISION_LIMITS.titleChars) || 'Diagram',
    summary: words(raw.summary, VISION_LIMITS.summaryChars),
    layout: LAYOUTS.includes(raw.layout) ? raw.layout : 'top to bottom',
    ...(source && { source }),
    shapes: kept,
    lines,
    questions,
  }
}

const linesOf = (draft) => draft.lines.map((l) => ({
  from: l.from,
  to: l.to,
  ...(l.label && { label: l.label }),
  ...(l.dashed && { dashed: true }),
  endArrow: l.arrow !== 'none',
  startArrow: l.arrow === 'both',
}))

// How far apart a picture's stickies may be pushed so that, all one size, none covers another.
const MAX_SPREAD = 4

/** A note centered where it was drawn, at its new size (a note drawn with no size is placed from its top left). */
function centeredOn(note, width, height) {
  const cx = note.x + (note.width ? note.width / 2 : width / 2)
  const cy = note.y + (note.height ? note.height / 2 : height / 2)
  return { x: Math.round(cx - width / 2), y: Math.round(cy - height / 2) }
}

/**
 * A positioned picture's notes once its stickies are one size: moved apart from the drawing's top left
 * (one factor for the whole drawing, so it keeps its shape) until no two stickies overlap, then each frame
 * grown to hold what is inside it, with room at its top for its heading (head).
 */
function spread(notes, draft, looks, side, head) {
  const center = (n) => ({ x: n.x + n.width / 2, y: n.y + n.height / 2 })
  const stickies = notes.filter((n) => looks.get(n.key) === 'sticky').map(center)
  const need = side + STICKY_SIZE.gap
  let factor = 1
  for (let i = 0; i < stickies.length; i += 1) {
    for (let j = i + 1; j < stickies.length; j += 1) {
      const dx = Math.abs(stickies[i].x - stickies[j].x)
      const dy = Math.abs(stickies[i].y - stickies[j].y)
      if (dx >= need || dy >= need) continue
      const apart = Math.min(dx > 0 ? need / dx : Infinity, dy > 0 ? need / dy : Infinity)
      // Stickies stacked on one another (a cluster on the board) are set side by side below, not by
      // blowing the whole drawing up: only a pair a modest spread can part sets the factor.
      if (apart <= MAX_SPREAD) factor = Math.max(factor, apart)
    }
  }
  const moved = notes.map((n) => {
    if (n.frame) return { ...n, x: Math.round(n.x * factor), y: Math.round(n.y * factor), width: Math.round(n.width * factor), height: Math.round(n.height * factor) }
    const c = center(n)
    return { ...n, x: Math.round(c.x * factor - n.width / 2), y: Math.round(c.y * factor - n.height / 2) }
  })
  // A sticky still on top of another (stacked where it was drawn) goes beside it, in reading order.
  const covers = (a, b) => a.x < b.x + b.width + STICKY_SIZE.gap && b.x < a.x + a.width + STICKY_SIZE.gap && a.y < b.y + b.height + STICKY_SIZE.gap && b.y < a.y + a.height + STICKY_SIZE.gap
  const order = moved.filter((n) => looks.get(n.key) === 'sticky').sort((a, b) => a.y - b.y || a.x - b.x)
  const settled = []
  for (const n of order) {
    for (let tries = 0; tries <= order.length; tries += 1) {
      const under = settled.find((m) => covers(n, m))
      if (!under) break
      n.x = under.x + under.width + STICKY_SIZE.gap
    }
    settled.push(n)
  }
  // Each frame holds what is inside it below its heading (inner frames first: twice, so a frame in a frame is held too).
  const byKey = new Map(moved.map((n) => [n.key, n]))
  for (let pass = 0; pass < 2; pass += 1) {
    for (const frame of moved.filter((n) => n.frame)) {
      const inside = draft.shapes.filter((s) => s.in === frame.key).map((s) => byKey.get(s.id)).filter(Boolean)
      if (!inside.length) continue
      const left = Math.min(frame.x, ...inside.map((m) => m.x - STICKY_SIZE.gap))
      const top = Math.min(frame.y, ...inside.map((m) => m.y - STICKY_SIZE.gap - head))
      const right = Math.max(frame.x + frame.width, ...inside.map((m) => m.x + m.width + STICKY_SIZE.gap))
      const bottom = Math.max(frame.y + frame.height, ...inside.map((m) => m.y + m.height + STICKY_SIZE.gap))
      Object.assign(frame, { x: left, y: top, width: right - left, height: bottom - top })
    }
  }
  return moved
}

/**
 * The board's title among its labels: the label that reads as the draft's title, else the one written highest
 * when it sits on no frame and above everything else on the board. Undefined when there is none.
 */
function titleOf(draft, looks) {
  const labels = draft.shapes.filter((s) => looks.get(s.id) === 'label')
  const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase()
  const named = labels.find((s) => same(s.text, draft.title))
  if (named) return named.id
  const top = labels.filter((s) => !s.in && s.y !== undefined).sort((a, b) => a.y - b.y)[0]
  if (!top) return undefined
  const below = draft.shapes.filter((s) => s.id !== top.id && s.y !== undefined)
  return below.every((s) => s.y >= top.y + (top.height || 0)) ? top.id : undefined
}

/** Whether the segment from a to b passes through the box (grown by pad on every side; a negative pad shrinks it). */
function crosses(a, b, box, pad) {
  const [x0, y0, x1, y1] = [box.x - pad, box.y - pad, box.x + box.width + pad, box.y + box.height + pad]
  const d = { x: b.x - a.x, y: b.y - a.y }
  // Liang-Barsky: the part of the segment (0 to 1) inside each of the box's four sides, narrowed side by side.
  const sides = [[-d.x, a.x - x0], [d.x, x1 - a.x], [-d.y, a.y - y0], [d.y, y1 - a.y]]
  const kept = sides.reduce((span, [p, q]) => {
    if (!span) return null
    if (p === 0) return q < 0 ? null : span
    const t = q / p
    const next = p < 0 ? { lo: Math.max(span.lo, t), hi: span.hi } : { lo: span.lo, hi: Math.min(span.hi, t) }
    return next.lo > next.hi ? null : next
  }, { lo: 0, hi: 1 })
  return Boolean(kept)
}

/**
 * A positioned board's lines, kept with their labels: a line whose straight way runs through the middle of another note (a sticky
 * between the two it joins, as on a board where the marker curved round it) goes around the notes in its way (the
 * engine's orthogonal line), so it never reads as joining that note and its label is never hidden under one.
 */
function routedLines(lines, notes) {
  const byKey = new Map(notes.map((n) => [n.key, n]))
  const middle = (n) => ({ x: n.x + n.width / 2, y: n.y + n.height / 2 })
  return lines.map((line) => {
    const [from, to] = [byKey.get(line.from), byKey.get(line.to)]
    if (!from || !to || from.frame || to.frame) return line
    // In its way: through the middle of another note (its middle half each way), not grazing a corner.
    const inWay = notes.some((n) => !n.frame && n !== from && n !== to && crosses(middle(from), middle(to), n, -Math.min(n.width, n.height) / 4))
    return inWay ? { ...line, lineType: 'orthogonal' } : line
  })
}

/**
 * The side the stickies come in at on a positioned board: their typical (middle) side as the picture drew them, or
 * larger when their frames have room, so a column's stickies fill it: in each frame, its widest row of stickies
 * shares its width with a gap between and round them; the tightest frame sets the size. 0 when nothing says.
 */
function boardSide(notes, draft, looks) {
  const stickies = notes.filter((n) => looks.get(n.key) === 'sticky' && n.width && n.height)
  const sides = stickies.map((n) => (n.width + n.height) / 2).sort((a, b) => a - b)
  const drawn = sides.length ? sides[Math.floor(sides.length / 2)] : 0
  const byKey = new Map(stickies.map((n) => [n.key, n]))
  const rooms = notes.filter((n) => n.frame && n.width).map((frame) => {
    const inside = draft.shapes.filter((s) => s.in === frame.key).map((s) => byKey.get(s.id)).filter(Boolean)
    if (!inside.length) return Infinity
    // A row: the stickies whose middles sit within half a sticky of one another, top to bottom.
    const rows = [...inside].sort((a, b) => a.y + a.height / 2 - (b.y + b.height / 2)).reduce((all, n) => {
      const row = all.at(-1)
      if (row && Math.abs(n.y + n.height / 2 - row.middle) < n.height / 2) row.count += 1
      else all.push({ middle: n.y + n.height / 2, count: 1 })
      return all
    }, [])
    const across = Math.max(...rows.map((r) => r.count))
    return (frame.width - (across + 1) * STICKY_SIZE.gap) / across
  })
  const room = Math.min(...rooms)
  return Number.isFinite(room) ? Math.max(drawn, Math.floor(room / STICKY_SIZE.step) * STICKY_SIZE.step) : drawn
}

/**
 * Each note in its look (sticky.mjs): a sticky as the + menu's Sticky Note in its color, every sticky of the
 * picture one size (as big as the photo drew them, or their words need); a label as words on the canvas, the
 * board's title larger than its headings; on a whiteboard, a frame's heading as large as the board's other
 * headings; a drawn shape as it was. A positioned drawing keeps each note's middle where it was drawn, moves its
 * stickies apart and routes a line around the notes in its way. → { notes, lines }
 */
function wearLooks(draft, notes, lines, positioned) {
  const shapes = new Map(draft.shapes.map((s) => [s.id, s]))
  const looks = new Map(draft.shapes.map((s) => [s.id, lookOf(s, draft.source)]))
  if (![...looks.values()].some((look) => look === 'sticky' || look === 'label')) return { notes, lines }
  const texts = notes.filter((n) => looks.get(n.key) === 'sticky').map((n) => n.text)
  const side = stickySideFor(texts, positioned ? boardSide(notes, draft, looks) : 0)
  const fontSize = stickyFontFor(texts, side)
  const heading = headingSize(side)
  const title = titleOf(draft, looks)
  const board = draft.source === 'whiteboard'
  const dressed = notes.map((note) => {
    const look = looks.get(note.key)
    if (look === 'frame' && board && positioned) return { ...note, slateStyle: boardFrameStyle(heading) }
    if (look !== 'sticky' && look !== 'label') return note
    // The paper is the sticky color, so the fill the picture showed is not kept as a fill of its own.
    const rest = { ...note }
    delete rest.fill
    const wordSize = note.key === title ? titleSize(side) : heading
    const size = look === 'sticky' ? { width: side, height: side } : labelBox(note.text, wordSize)
    const slateStyle = look === 'sticky' ? stickyNoteStyle(stickyColorOf(shapes.get(note.key)), fontSize) : labelStyle(wordSize)
    const shape = look === 'sticky' ? STICKY_SHAPE : 'rectangle'
    if (!positioned) return { ...rest, shape, slateStyle, size }
    return { ...rest, shape, slateStyle, ...size, ...centeredOn(note, size.width, size.height) }
  })
  if (!positioned) return { notes: dressed, lines }
  // A positioned note the drawing gave no size keeps the size graph.mjs fits to its words: measured here to move it.
  const sized = dressed.map((n) => (n.width && n.height ? n : { ...n, ...noteSize(n.text, n.shape) }))
  const placed = spread(sized, draft, looks, side, board ? Math.round(heading * 1.5) : STICKY_SIZE.gap)
  return { notes: placed, lines: routedLines(lines, placed) }
}

/**
 * A checked draft as the model graph.mjs draws. "as drawn" with places for most shapes keeps them
 * (a positioned graph: frames behind, sizes on the grid at twice its scale); otherwise it is laid out
 * in its direction, its frames as groups. Its notes wear their looks (wearLooks): on a whiteboard,
 * every note a sticky.
 */
export function modelOf(draft) {
  const placed = draft.shapes.filter((s) => s.x !== undefined && s.y !== undefined)
  const positioned = draft.layout === 'as drawn' && placed.length >= Math.ceil(draft.shapes.length * 0.8)
  const warnings = []
  if (positioned) {
    // A shape the agent gave no place goes under the drawing, one beside another.
    const bottom = Math.max(...placed.map((s) => s.y + (s.height || 60)))
    const left = Math.min(...placed.map((s) => s.x))
    let unplaced = 0
    const where = new Map(draft.shapes.map((s) => [s.id, s.x !== undefined && s.y !== undefined ? { x: s.x, y: s.y, width: s.width, height: s.height } : { x: left + 220 * unplaced++, y: bottom + 60 }]))
    // A frame drawn with no size wraps what it holds.
    for (const s of draft.shapes) {
      const at = where.get(s.id)
      if (!s.frame || (at.width && at.height)) continue
      const inside = draft.shapes.filter((m) => m.in === s.id).map((m) => where.get(m.id))
      const x = Math.min(...inside.map((m) => m.x)) - 20
      const y = Math.min(...inside.map((m) => m.y)) - 40
      where.set(s.id, { x, y, width: Math.max(...inside.map((m) => m.x + (m.width || 100))) + 20 - x, height: Math.max(...inside.map((m) => m.y + (m.height || 50))) + 20 - y })
    }
    const notes = draft.shapes.map((s) => {
      const at = where.get(s.id)
      return {
        key: s.id,
        text: s.text.trim(),
        shape: s.shape,
        x: at.x * SCALE,
        y: at.y * SCALE,
        ...(at.width && at.height && { width: Math.max(40, at.width * SCALE), height: Math.max(30, at.height * SCALE) }),
        ...(s.fill && { fill: s.fill }),
        ...(s.frame && { frame: true }),
      }
    })
    return { type: 'graph', title: draft.title, positioned: true, ...wearLooks(draft, notes, linesOf(draft), true), warnings }
  }
  const frames = draft.shapes.filter((s) => s.frame)
  const { notes } = wearLooks(draft, draft.shapes.filter((s) => !s.frame).map((s) => ({ key: s.id, text: s.text.trim(), shape: s.shape, ...(s.fill && { fill: s.fill }) })), [], false)
  const groups = frames.map((f) => ({ key: f.id, title: f.text, members: draft.shapes.filter((s) => s.in === f.id).map((s) => s.id) })).filter((g) => g.members.length)
  const frameIds = new Set(frames.map((f) => f.id))
  return {
    type: 'graph', title: draft.title, positioned: false, direction: draft.layout === 'left to right' ? 'LR' : 'TB',
    notes, lines: linesOf(draft).filter((l) => !frameIds.has(l.from) && !frameIds.has(l.to)), groups, warnings,
  }
}

/** The plan a person reads before anything is drawn: what it is, how big, and the agent's questions. */
export function planOf(draft) {
  const frames = draft.shapes.filter((s) => s.frame).length
  return {
    title: draft.title,
    summary: draft.summary,
    layout: draft.layout,
    notes: draft.shapes.length - frames,
    frames,
    lines: draft.lines.length,
    outline: draft.shapes.filter((s) => !s.frame).slice(0, 40).map((s) => s.text.trim().split('\n')[0].slice(0, 80)),
    questions: draft.questions,
  }
}

// Scoring a reading against what the picture holds (the eval set, ai-control/evals/vision.mjs): how
// many expected notes and lines it found. Words are compared loosely (case, spacing, punctuation).
const norm = (text) => String(text ?? '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/**
 * Recall of a draft against the expected { notes: [text], lines: [[from text, to text]] }: a note is
 * found when a shape's words hold its words as whole words (or the other way round); a line when a line joins two
 * such shapes, either way round. → { notes, lines, foundNotes, foundLines }
 */
export function recallOf(draft, expected) {
  const shapes = (draft?.shapes || []).filter((s) => !s.frame).map((s) => ({ id: s.id, text: norm(s.text) }))
  const match = (text) => {
    const want = norm(text)
    // whole words only: "api" is found in "public api", never in "rapid"
    const holds = (a, b) => ` ${a} `.includes(` ${b} `)
    return shapes.filter((s) => s.text && want && (holds(s.text, want) || holds(want, s.text))).map((s) => s.id)
  }
  const foundNotes = (expected.notes || []).filter((text) => match(text).length > 0)
  const joined = new Set((draft?.lines || []).flatMap((l) => [`${l.from}>${l.to}`, `${l.to}>${l.from}`]))
  const foundLines = (expected.lines || []).filter(([a, b]) => match(a).some((x) => match(b).some((y) => joined.has(`${x}>${y}`))))
  const ratio = (found, all) => (all.length ? found.length / all.length : 1)
  return { notes: ratio(foundNotes, expected.notes || []), lines: ratio(foundLines, expected.lines || []), foundNotes, foundLines }
}
