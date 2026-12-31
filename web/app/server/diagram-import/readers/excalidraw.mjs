// Excalidraw (.excalidraw, its JSON, or the scene an excalidraw.com share link holds, decrypted in
// the browser): shapes where they were drawn, as large, with their fill, border, words, opacity and
// turn; words the size, side and color they had; lines and arrows with their width, color, labels,
// arrowheads and dashes; frames as frames, their name inside with room; groups as groups; free-hand
// strokes as pen strokes; pictures (an image element and its file's dataURL in the drawing's files)
// as photo notes where they sit (pictures.mjs). What a slate draws another way or not at all is
// counted and said (warnings). Widths, dashes and paddings are Excalidraw's own (packages/element/src/shape.ts,
// packages/common/src/constants.ts, read 2026-12-30).
import { validateShapePath } from 'slateboxjs/shapes'
import { borderWidthFor } from '../../../imports/api/common/drawn-border.mjs'
import { appendText, checkCounts, color, cleanText, IMPORT_LIMITS, readJson, refuse, safeLink, textOn, tint } from '../common.mjs'
import { pictureTaker } from '../pictures.mjs'

const SHAPES = { rectangle: 'rectangle', ellipse: 'ellipse', diamond: 'diamond', stickynote: 'stickynote' }
// Excalidraw's fonts by number, as the nearest font a note offers: its two hand-drawn ones, its plain ones, its code ones.
const HAND = 'Indie Flower'
const FONTS = { 1: HAND, 2: 'Arial', 3: 'Roboto Mono', 5: HAND, 6: 'Manrope', 7: 'Titan One', 8: 'Roboto Mono', 9: 'Arial' }
// A hatched fill is mostly paper: how far its color goes toward white to look as light as it did.
const HATCHED = { hachure: 0.5, zigzag: 0.5, 'cross-hatch': 0.3 }
const X_ALIGN = { left: 'left', center: 'middle', right: 'right' }
const Y_ALIGN = { top: 'top', middle: 'middle', bottom: 'bottom' }
// The engine keeps words this far from a note's sides, and wraps them 14 px narrower than the note.
const WORDS_SIDE = 5
const WRAP_ROOM = 14
// A frame's name stands inside it, its first letter 16 px from the left and 13 from the top, on a band of its own.
const FRAME_NAME = { fontSize: 16, offset: { x: 11, y: 8 }, band: 44 }
const PEN_SIZE = 4.25
// The smallest and largest a note is drawn (graph.mjs).
const SMALLEST = 20
const LARGEST = 5000
// What strokes may bring: a pen stroke holds up to 2,000 points, and all together stay a small part of a slate.
const STROKE_LIMITS = { each: 2000, all: 60000 }

const num = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback)
// A file's own words are looked up as they are written, never as what every object has (a font called "constructor").
const listed = (table, key) => (Object.hasOwn(table, String(key)) ? table[String(key)] : undefined)
const within = (value, low, high) => Math.min(high, Math.max(low, value))
const round = (value) => Math.round(value * 100) / 100
// Where a thing lies: a stray number far off the canvas is brought to its edge, so one mark never costs the whole drawing.
const FAR = 400000
const place = (value) => within(num(value), -FAR, FAR)
const fill = (value) => (value && value !== 'transparent' ? color(value) : undefined)
// Our own export says so (diagram-export/excalidraw.mjs): its boxes and fonts are a slate's already.
const ours = (el) => el?.customData?.slatebox === true
const seen = (el) => within(num(el.opacity, 100), 0, 100) / 100
const strokeOf = (el) => within(num(el.strokeWidth, 2), 0.1, 64)
const pointsOf = (el) => (Array.isArray(el.points) ? el.points : []).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
const plural = (n, one, many) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

export function sniffExcalidraw(text) {
  return /^\s*\{[\s\S]{0,200}"type"\s*:\s*"excalidraw(\/clipboard)?"/.test(text)
}

/** A scene ({ type: 'excalidraw', elements }) or its JSON → the graph model. */
export function readExcalidraw(input) {
  const scene = typeof input === 'string' ? readJson(fewerPoints(input), 'Excalidraw') : input
  const elements = Array.isArray(scene) ? scene : Array.isArray(scene?.elements) ? scene.elements : null
  if (!elements) refuse('This is not an Excalidraw drawing: it holds no elements. Export it from Excalidraw as a .excalidraw file.')
  const live = elements.filter((el) => el && typeof el === 'object' && typeof el.type === 'string' && !el.isDeleted).map(thinned)
  // A file's own list goes with the points nobody needs, before anything is made of the rest.
  if (typeof input === 'string') elements.length = 0
  if (live.length > 20000) refuse('The drawing holds more than 20,000 elements; a slate holds up to 1,000 notes.', 'diagram_too_large')
  // Words bound to a shape or an arrow (containerId), by the element they sit in, and the first such words' own look.
  const bound = new Map()
  const boundLook = new Map()
  for (const el of live) {
    if (el.type !== 'text' || !el.containerId) continue
    const text = cleanText(el.originalText ?? el.text)
    if (!text) continue
    const holder = String(el.containerId)
    bound.set(holder, appendText(bound.get(holder), text))
    if (!boundLook.has(holder)) boundLook.set(holder, el)
  }
  // The top of what each frame holds, for its name to stand clear of it.
  const frameTop = new Map()
  for (const el of live) {
    if (el.frameId == null || el.type === 'arrow' || el.type === 'line' || (el.type === 'text' && el.containerId)) continue
    const key = String(el.frameId)
    frameTop.set(key, Math.min(frameTop.get(key) ?? Infinity, place(el.y)))
  }
  // The drawing's files (images), by id: { mimeType, dataURL }.
  const files = scene && typeof scene === 'object' && !Array.isArray(scene) && scene.files && typeof scene.files === 'object' ? scene.files : {}
  const pictures = pictureTaker()
  // What will stand on the slate, for an arrow to end on: an arrow to anything else ends where it was drawn.
  const taken = new Map()
  const standing = new Set()
  for (const el of live) {
    const large = Math.abs(num(el.width)) > 0 && Math.abs(num(el.height)) > 0
    if (el.type === 'image' && large) {
      const file = el.fileId != null && Object.hasOwn(files, String(el.fileId)) ? files[String(el.fileId)] : null
      const picture = typeof file?.dataURL === 'string' ? pictures.take({ dataUrl: file.dataURL }) : pictures.leaveOut('missing')
      if (!picture.missing) taken.set(String(el.id), picture)
    }
    if (((listed(SHAPES, el.type) || el.type === 'frame' || el.type === 'magicframe') && large) || taken.has(String(el.id))
      || (el.type === 'text' && !el.containerId && cleanText(el.originalText ?? el.text)) || (el.type === 'line' && !el.startBinding && !el.endBinding && closedOutline(el, flatPath(el)))) standing.add(String(el.id))
  }
  const notes = []
  const lines = []
  const strokes = []
  const told = { embeds: 0, unknown: 0, hatched: 0, heads: 0, bends: 0, loose: 0, looseDashed: 0, nested: 0, hand: false, crowded: 0, links: 0, fills: 0, lineWords: 0, under: 0, small: 0, large: 0, cropped: 0 }
  // A note is 20 to 5,000 px each way: anything smaller or larger comes as near as it can, around its own middle.
  const sized = (box) => {
    const width = within(box.width, SMALLEST, LARGEST)
    const height = within(box.height, SMALLEST, LARGEST)
    if (width > box.width || height > box.height) told.small += 1
    if (width < box.width || height < box.height) told.large += 1
    return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height }
  }
  const unlinked = (el) => { if (safeLink(el.link)) told.links += 1 }
  let strokePoints = 0
  const pen = (stroke) => {
    if (strokes.length >= IMPORT_LIMITS.notes || strokePoints + stroke.points.length > STROKE_LIMITS.all) {
      told.crowded += 1
      return false
    }
    strokePoints += stroke.points.length
    strokes.push(stroke)
    return true
  }
  // The outermost group an element is in (Excalidraw lists them from the innermost): what is grouped moves together.
  const groupOf = (el) => {
    const ids = Array.isArray(el.groupIds) ? el.groupIds : []
    if (ids.length > 1) told.nested += 1
    return ids.length ? { group: String(ids.at(-1)) } : {}
  }
  const turned = (el) => {
    const degrees = round((num(el.angle) * 180) / Math.PI) % 360
    return degrees ? { rotationAngle: degrees } : {}
  }
  const wordsLook = (el) => {
    if (!el) return {}
    // Our own file says 2 for a slate's font; any other number was chosen in Excalidraw since.
    const font = ours(el) && Number(el.fontFamily) === 2 ? null : listed(FONTS, el.fontFamily)
    if (font === HAND) told.hand = true
    return {
      ...(Number(el.fontSize) > 0 && { fontSize: within(round(Number(el.fontSize)), 1, 500) }),
      ...(font && { fontFamily: font }),
      // This font's joined fi leaves a gap after it ("Traefi k"); any spacing at all sets the two letters apart.
      ...(font === HAND && { letterSpacing: 0.001 }),
      ...(listed(X_ALIGN, el.textAlign) && { textXAlign: listed(X_ALIGN, el.textAlign) }),
      ...(listed(Y_ALIGN, el.verticalAlign) && { textYAlign: listed(Y_ALIGN, el.verticalAlign) }),
      ...(seen(el) < 1 && { textOpacity: seen(el) }),
    }
  }
  const borderLook = (el, shape, width, height) => ({
    borderWidth: borderWidthFor(strokeOf(el), shape, width, height),
    ...((el.strokeStyle === 'dashed' || el.strokeStyle === 'dotted') && { borderStyle: el.strokeStyle }),
    ...(seen(el) < 1 && { opacity: seen(el) }),
  })
  // A shape's fill as it looked: a hatched one lighter; one without a fill see-through where it lies over something, else white paper.
  const paper = (el, box) => {
    const own = fill(el.backgroundColor)
    if (own) for (const s of strokes) if (!s.under && s.box.x < box.x + box.width && box.x < s.box.x + s.box.width && s.box.y < box.y + box.height && box.y < s.box.y + s.box.height) { s.under = true; told.under += 1 }
    if (own && listed(HATCHED, el.fillStyle)) told.hatched += 1
    if (own) return listed(HATCHED, el.fillStyle) ? tint(own, listed(HATCHED, el.fillStyle)) : own
    const over = (other) => !other.frame && box.x < other.x + other.width && other.x < box.x + box.width && box.y < other.y + other.height && other.y < box.y + box.height
    return notes.length <= IMPORT_LIMITS.notes && (notes.some(over) || strokes.some((s) => over(s.box))) ? 'transparent' : '#ffffff'
  }
  const headed = (value) => value !== null && value !== undefined && value !== 'none'
  for (const el of live) {
    const id = String(el.id)
    const x = place(el.x)
    const y = place(el.y)
    const width = Math.min(FAR, Math.abs(num(el.width)))
    const height = Math.min(FAR, Math.abs(num(el.height)))
    if (listed(SHAPES, el.type)) {
      if (width <= 0 || height <= 0) continue
      const box = sized({ x, y, width, height })
      const background = paper(el, box)
      const stroke = color(el.strokeColor)
      const shape = el.type === 'rectangle' && el.roundness ? 'roundedrectangle' : listed(SHAPES, el.type)
      const words = bound.get(id) ?? cleanText(el.label?.text)
      const spoken = boundLook.get(id)
      const bare = el.strokeColor === 'transparent' || el.type === 'stickynote'
      notes.push({
        key: id,
        text: words || '',
        shape,
        ...box,
        fill: background,
        stroke,
        ...(bare && { noBorder: true }),
        color: color(spoken?.strokeColor) ?? (fill(el.backgroundColor) ? textOn(background) : stroke && stroke !== '#1e1e1e' ? stroke : '#1e1e1e'),
        ...(safeLink(el.link) && { link: safeLink(el.link) }),
        look: { ...borderLook(el, shape, box.width, box.height), ...(bare && { borderWidth: 0 }), ...turned(el), ...wordsLook(spoken) },
        ...groupOf(el),
      })
    } else if (el.type === 'frame' || el.type === 'magicframe') {
      if (width <= 0 || height <= 0) continue
      // Excalidraw writes a frame's name above it; here it stands inside, so a frame whose first shapes sit at its very top begins a little higher.
      const up = Math.max(0, Math.min(FRAME_NAME.band, y + FRAME_NAME.band - (frameTop.get(id) ?? Infinity)))
      const box = sized({ x, y: y - up, width, height: height + up })
      unlinked(el)
      notes.push({
        key: id, text: cleanText(el.name) || 'Frame', ...box, frame: true, frameShape: 'roundedrectangle',
        slateStyle: {
          backgroundColor: '#ffffff', borderColor: '#bbbbbb', borderWidth: borderWidthFor(2, 'roundedrectangle', width, height), foregroundColor: '#495057',
          fontSize: FRAME_NAME.fontSize, textXAlign: 'left', textYAlign: 'top', textOffset: { ...FRAME_NAME.offset },
        },
      })
    } else if (el.type === 'text' && !el.containerId) {
      const text = cleanText(el.originalText ?? el.text)
      if (!text) continue
      // The note is as much wider than the words as the engine keeps free beside them, and a little for a font that runs
      // wider; it grows away from the side the words are set to, so they begin (or end, or center) where they did.
      const wide = ours(el) ? Math.max(width, 40) : Math.max(width, 20) * (el.autoResize === false ? 1 : 1.15) + WRAP_ROOM
      const left = ours(el) ? x : el.textAlign === 'right' ? x + width + WORDS_SIDE - wide : el.textAlign === 'center' ? x + width / 2 - wide / 2 : x - WORDS_SIDE
      // As tall as the engine asks for these words at least, or the canvas would make it taller as it opens.
      const tall = Math.max(height * (ours(el) ? 1 : 1.2) + (ours(el) ? 0 : WRAP_ROOM + 2), 30)
      // A note turns about its own middle, which is not the words' own where the room is on one side: it is set so that the words stay in place.
      const middle = { x: x + width / 2, y: y + height / 2 }
      const at = turnedAbout({ x: left + wide / 2, y: ours(el) ? y + tall / 2 : middle.y }, middle, num(el.angle))
      notes.push({
        key: id, text, shape: 'rectangle', ...sized({ x: at.x - wide / 2, y: at.y - tall / 2, width: wide, height: tall }), textOnly: true, color: color(el.strokeColor),
        ...(safeLink(el.link) && { link: safeLink(el.link) }),
        look: { textXAlign: 'left', ...wordsLook(el), textYAlign: 'middle', ...turned(el) },
        ...groupOf(el),
      })
    } else if (el.type === 'arrow' || el.type === 'line') {
      const end = (binding) => (binding?.elementId != null && standing.has(String(binding.elementId)) ? String(binding.elementId) : null)
      const from = end(el.startBinding)
      const to = end(el.endBinding)
      const flat = flatPath(el)
      const path = turnedPath(flat, curved(el, flat), num(el.angle))
      unlinked(el)
      const words = bound.get(id) ?? cleanText(el.label?.text)
      const spoken = boundLook.get(id)
      const startArrow = headed(el.startArrowhead)
      // An Excalidraw line has no arrowheads unless one is set; an arrow's end defaults to one.
      const endArrow = el.type === 'arrow' ? el.endArrowhead !== null && el.endArrowhead !== 'none' : headed(el.endArrowhead)
      const ink = color(el.strokeColor) ?? '#1e1e1e'
      if ((from || to) && from !== to && (path.length > 1 || (from && to))) {
        const back = !from
        told.heads += [startArrow && el.startArrowhead, endArrow && el.endArrowhead].filter((kind) => kind && kind !== 'arrow').length
        if (path.length > 2 && !ours(el)) told.bends += 1
        if (words && spoken && !ours(el)) told.lineWords += 1
        const at = Number.isFinite(spoken?.labelPosition) ? within(spoken.labelPosition, 0.05, 0.95) : null
        lines.push({
          from: back ? to : from,
          // A line whose far end is on no shape keeps that end where it was drawn.
          ...(from && to ? { to } : { toPoint: back ? path[0] : path.at(-1) }),
          label: words,
          startArrow: back ? endArrow : startArrow,
          endArrow: back ? startArrow : endArrow,
          dashed: el.strokeStyle === 'dashed',
          dotted: el.strokeStyle === 'dotted',
          look: {
            lineColor: ink,
            lineWidth: strokeOf(el),
            lineType: el.elbowed ? 'orthogonal' : ours(el) || path.length > 2 && el.roundness ? 'bezier' : 'straight',
            ...(seen(el) < 1 && { lineOpacity: seen(el) }),
            ...(Number(spoken?.fontSize) > 0 && { labelFontSize: within(round(Number(spoken.fontSize)), 8, 72) }),
            ...(at !== null && { labelPosition: back ? round(1 - at) : round(at) }),
          },
        })
        continue
      }
      if (path.length < 2) continue
      const outline = closedOutline(el, flat)
      if (outline) {
        const box = sized(outline.box)
        notes.push({
          key: id, text: words || '', outline: outline.d, ...box, fill: paper(el, box), stroke: ink,
          ...(el.strokeColor === 'transparent' && { noBorder: true }), color: color(spoken?.strokeColor) ?? '#1e1e1e',
          look: { ...borderLook(el, 'custom', box.width, box.height), ...(el.strokeColor === 'transparent' && { borderWidth: 0 }), ...turned(el), ...wordsLook(spoken) },
          ...groupOf(el),
        })
        continue
      }
      if (fill(el.backgroundColor) && loops(path)) told.fills += 1
      const drawn = drawnLine(el, path, startArrow, endArrow)
      if (!pen({ key: id, points: drawn, box: boxOf(drawn), color: ink, size: Math.max(1, strokeOf(el)), ...(seen(el) < 1 && { opacity: seen(el) }), ...groupOf(el) })) continue
      told.loose += 1
      if (el.strokeStyle === 'dashed' || el.strokeStyle === 'dotted') told.looseDashed += 1
      if (words) {
        const mid = pointAt(path, 0.5)
        const size = Number(spoken?.fontSize) > 0 ? Number(spoken.fontSize) : 20
        const wide = Math.max(num(spoken?.width), size * 2) * 1.15 + WRAP_ROOM
        const tall = Math.max(num(spoken?.height), size * 1.25) * 1.2 + WRAP_ROOM + 2
        notes.push({ key: `${id}:words`, text: words, shape: 'rectangle', x: mid.x - wide / 2, y: mid.y - tall / 2, width: wide, height: tall, textOnly: true, color: color(spoken?.strokeColor), look: { ...wordsLook(spoken), textXAlign: 'middle', textYAlign: 'middle' }, ...groupOf(el) })
      }
    } else if (el.type === 'image') {
      if (width <= 0 || height <= 0) continue
      const picture = taken.get(id)
      if (!picture) continue
      if (el.crop) told.cropped += 1
      unlinked(el)
      notes.push({ key: id, picture, text: '', ...sized({ x, y, width, height }), look: { ...turned(el), ...(seen(el) < 1 && { opacity: seen(el) }) }, ...groupOf(el) })
    } else if (el.type === 'freedraw') {
      const drawn = penPoints(el, x, y)
      unlinked(el)
      if (fill(el.backgroundColor) && loops(drawn.map(([px, py]) => ({ x: px, y: py })))) told.fills += 1
      if (drawn.length) pen({ key: id, points: drawn, box: boxOf(drawn), color: color(el.strokeColor) ?? '#1e1e1e', size: within(round(strokeOf(el) * (el.strokeOptions?.variability === 'constant' ? 1.4 : PEN_SIZE)), 1, 64), ...(seen(el) < 1 && { opacity: seen(el) }), ...groupOf(el) })
    } else if (el.type === 'embeddable' || el.type === 'iframe') told.embeds += 1
    else if (el.type !== 'text' && el.type !== 'selection') told.unknown += 1
  }
  checkCounts(notes.length, lines.length)
  // Shapes and words come first: strokes take the room that is left.
  const room = IMPORT_LIMITS.notes - notes.length
  if (strokes.length > room) told.crowded += strokes.splice(room).length
  const warnings = [...pictures.warnings()]
  const say = (n, one, many, rest) => n && warnings.push(`${plural(n, one, many)} ${rest}`)
  say(told.embeds, 'embedded page is', 'embedded pages are', 'left out.')
  say(told.unknown, 'element is', 'elements are', `of a kind Slatebox does not know and ${told.unknown === 1 ? 'is' : 'are'} left out.`)
  say(told.crowded, 'pen stroke or loose line is', 'pen strokes and loose lines are', 'left out: the drawing holds more than a slate takes.')
  say(told.hatched, 'hatched fill is', 'hatched fills are', 'drawn as a plain, lighter color.')
  say(told.heads, 'arrowhead of another kind is', 'arrowheads of another kind are', 'drawn as a plain arrowhead.')
  say(told.bends, 'line with bends of its own takes', 'lines with bends of their own take', "Slatebox's own way between the two ends.")
  say(told.loose, 'line that joins no two things is', 'lines that join no two things are', `drawn with the pen: ${told.loose === 1 ? 'it does' : 'they do'} not follow a shape you move${told.looseDashed ? `, and dashes there become a whole line (${told.looseDashed})` : ''}.`)
  say(told.lineWords, "line's words keep", "lines' words keep", "their size, but take a slate's own font and color.")
  say(told.links, 'link is', 'links are', 'left out: here a shape or words can hold one, a line, a stroke, a picture or a frame can not.')
  say(told.cropped, 'cropped picture is', 'cropped pictures are', 'shown whole.')
  say(told.fills, 'closed stroke loses', 'closed strokes lose', `${told.fills === 1 ? 'its' : 'their'} fill.`)
  say(told.under, 'stroke that lay under a filled shape is', 'strokes that lay under filled shapes are', 'drawn over it.')
  say(told.small, 'thing smaller than 20 pixels is', 'things smaller than 20 pixels are', 'drawn 20 pixels large.')
  say(told.large, 'thing larger than 5,000 pixels is', 'things larger than 5,000 pixels are', 'drawn 5,000 pixels large.')
  if (told.nested) warnings.push('A group inside another group is one with the outer group here.')
  if (told.hand) warnings.push(`Words in Excalidraw's hand-drawn font are set in ${HAND}.`)
  if (live.some((el) => el.type !== 'text' && num(el.roughness) > 0 && !/^(frame|magicframe|image|freedraw|embeddable|iframe)$/.test(el.type))) warnings.push('The hand-drawn wobble of outlines is left out: they are drawn as clean lines.')
  return { type: 'graph', title: null, positioned: true, notes, lines, strokes: strokes.map(({ under, ...stroke }) => stroke), warnings }
}

/** A point turned about another, by an angle as Excalidraw writes it (radians, clockwise on the screen). */
function turnedAbout(point, middle, angle) {
  if (!angle) return point
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)]
  const [dx, dy] = [point.x - middle.x, point.y - middle.y]
  return { x: middle.x + dx * cos - dy * sin, y: middle.y + dx * sin + dy * cos }
}

// Where the next mark of a JSON text stands that is no space.
const mark = (text, i) => {
  while (i < text.length && (text.charCodeAt(i) === 32 || (text.charCodeAt(i) >= 9 && text.charCodeAt(i) <= 13))) i += 1
  return i
}

/**
 * Walks a list of points written in a JSON text, from behind its first bracket: `each(from, to)` gets where every point is
 * written. Returns { count, end } (end: its last bracket), or null when it holds anything but points of plain numbers.
 */
function walkPoints(text, start, each) {
  let count = 0
  for (let i = mark(text, start); ; i = mark(text, i + 1)) {
    if (text.charCodeAt(i) !== 91) return null
    const from = i
    let commas = 0
    for (i += 1; text.charCodeAt(i) !== 93; i += 1) {
      const c = text.charCodeAt(i)
      if (c === 44) commas += 1
      // digits, + - . e E and spaces
      else if (!((c >= 48 && c <= 57) || c === 43 || c === 45 || c === 46 || c === 69 || c === 101 || c === 32 || (c >= 9 && c <= 13))) return null
    }
    if (!commas) return null
    each?.(from, i + 1)
    count += 1
    i = mark(text, i + 1)
    if (text.charCodeAt(i) === 93) return { count, end: i }
    if (text.charCodeAt(i) !== 44) return null
  }
}

/**
 * The same drawing with its long lists of points cut down before the JSON is parsed: a stroke may be written with millions
 * of them, a pen stroke here holds 2,000. The same points stay as `thinned` picks, and how many there were is written
 * beside them. A list that holds anything but points stays as it is.
 */
function fewerPoints(text) {
  const parts = []
  let done = 0
  for (const lists = /"points"[ \t\r\n]*:[ \t\r\n]*\[/g, most = STROKE_LIMITS.each; lists.exec(text);) {
    const start = lists.lastIndex
    const was = walkPoints(text, start)
    if (!was) continue
    lists.lastIndex = was.end
    if (was.count <= most) continue
    const kept = []
    let at = 0
    walkPoints(text, start, (from, to) => {
      if (at === Math.round((kept.length * (was.count - 1)) / (most - 1))) kept.push(text.slice(from, to))
      at += 1
    })
    parts.push(text.slice(done, start), kept.join(), `],"pointsWere":${was.count}`)
    done = was.end + 1
  }
  return parts.length ? parts.join('') + text.slice(done) : text
}

/**
 * An element with at most as many points as a pen stroke holds, and the pressures that belong to them. A file may hold
 * millions of points: they are picked by their place, evenly spread, before any is looked at.
 */
function thinned(el) {
  if (!Array.isArray(el.points)) return el
  const were = Math.max(el.points.length, num(el.pointsWere, 0))
  if (were <= STROKE_LIMITS.each) return el
  const paired = Array.isArray(el.pressures) && el.pressures.length >= were
  return { ...el, points: spread(el.points, STROKE_LIMITS.each), pressures: paired ? spread(el.pressures.slice(0, were), STROKE_LIMITS.each) : null }
}

/** A line's own points where they lie on the canvas before any turn. */
const flatPath = (el) => pointsOf(el).map(([px, py]) => ({ x: place(place(el.x) + px), y: place(place(el.y) + py) }))

/** Points turned about the middle of the box of what is drawn through them, as Excalidraw turns a line or a stroke. */
function turnedPath(points, drawn, angle) {
  if (!angle || !points.length) return points
  const box = boxOf(drawn)
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  return points.map((point) => turnedAbout(point, middle, angle))
}

/** At most this many of a list, evenly spread, its first and last always among them. */
const spread = (list, most) => (list.length <= most ? list : Array.from({ length: most }, (_, k) => list[Math.round((k * (list.length - 1)) / (most - 1))]))

/** Does a path end where it began (Excalidraw fills it then)? */
const loops = (path) => path.length > 2 && Math.hypot(path[0].x - path.at(-1).x, path[0].y - path.at(-1).y) <= 8

/** The box around points ([x, y] or {x, y}). */
function boxOf(points) {
  let [x, y, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const p of points) {
    const [px, py] = Array.isArray(p) ? p : [p.x, p.y]
    x = Math.min(x, px)
    y = Math.min(y, py)
    right = Math.max(right, px)
    bottom = Math.max(bottom, py)
  }
  return { x, y, width: right - x, height: bottom - y }
}

/** A free-hand stroke's points on the canvas with the pen's pressure, at most as many as a pen stroke holds. */
function penPoints(el, x, y) {
  const points = pointsOf(el)
  const pressures = !el.simulatePressure && Array.isArray(el.pressures) && el.pressures.length >= points.length ? el.pressures : null
  // Without a pen's own pressure Excalidraw reckons one from the speed: a light hand, as drawn with a mouse.
  const light = el.simulatePressure || !pressures ? 0.25 : 0.5
  const all = points.map(([px, py]) => ({ x: x + px, y: y + py }))
  const way = turnedPath(all, all, num(el.angle)).map((p, k) => [round(place(p.x)), round(place(p.y)), pressures ? round(within(num(pressures[k], light), 0, 1)) : light])
  return spread(way, STROKE_LIMITS.each)
}

/** The point a share of the way along a path. */
function pointAt(path, share) {
  const lengths = path.slice(1).map((p, k) => Math.hypot(p.x - path[k].x, p.y - path[k].y))
  let left = lengths.reduce((sum, n) => sum + n, 0) * share
  for (const [k, length] of lengths.entries()) {
    if (left <= length && length > 0) return { x: path[k].x + ((path[k + 1].x - path[k].x) * left) / length, y: path[k].y + ((path[k + 1].y - path[k].y) * left) / length }
    left -= length
  }
  return path.at(-1)
}

/** A path as Excalidraw draws it: straight between its points, or (roundness) a curve through them. */
function curved(el, path) {
  if (!el.roundness || path.length < 3) return path
  const out = [path[0]]
  const steps = Math.max(2, Math.min(12, Math.floor(400 / path.length)))
  for (let k = 0; k < path.length - 1; k += 1) {
    const [a, b, c, d] = [path[k - 1] ?? path[k], path[k], path[k + 1], path[k + 2] ?? path[k + 1]]
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps
      const at = (key) => 0.5 * (2 * b[key] + (c[key] - a[key]) * t + (2 * a[key] - 5 * b[key] + 4 * c[key] - d[key]) * t * t + (3 * b[key] - a[key] - 3 * c[key] + d[key]) * t * t * t)
      out.push({ x: at('x'), y: at('y') })
    }
  }
  return out
}

/** A line that ends where it began is a shape of its own (a polygon): its outline and box; null for any other line. */
function closedOutline(el, path) {
  if (el.type !== 'line' || path.length < 4) return null
  if (!el.polygon && !loops(path)) return null
  // An outline holds up to 300 steps: of a longer one every so-many-th point, never its first part alone.
  const drawn = spread(curved(el, path), 290)
  const box = boxOf(drawn)
  const most = Math.max(box.width, box.height)
  if (!(box.width >= 2) || !(box.height >= 2)) return null
  const scale = Math.min(1, 5000 / most)
  const d = `${drawn.map((p, k) => `${k ? 'L' : 'M'} ${round((p.x - box.x) * scale)} ${round((p.y - box.y) * scale)}`).join(' ')} Z`
  return validateShapePath(d).ok ? { d, box } : null
}

/** A line or arrow on no shape, as the points a pen would draw: along it, with each arrowhead's two sides. */
function drawnLine(el, path, startArrow, endArrow) {
  const way = curved(el, path)
  const long = way.slice(1).reduce((sum, p, k) => sum + Math.hypot(p.x - way[k].x, p.y - way[k].y), 0)
  const head = Math.min(20, long / 2)
  const sides = (tip, before) => {
    const back = Math.atan2(before.y - tip.y, before.x - tip.x)
    return [-1, 1].map((side) => ({ x: tip.x + Math.cos(back + side * 0.4) * head, y: tip.y + Math.sin(back + side * 0.4) * head }))
  }
  const start = startArrow ? sides(way[0], way[1]).flatMap((side) => [way[0], side]).concat([way[0]]) : []
  const end = endArrow ? sides(way.at(-1), way.at(-2)).flatMap((side) => [side, way.at(-1)]) : []
  const all = [...start, ...way, ...end]
  // Points close together keep corners sharp: the pen smooths a stroke between its points. A long straight way needs them only near its ends.
  const step = Math.max(3, long / 600)
  const out = [[round(all[0].x), round(all[0].y), 0.5]]
  for (const [k, p] of all.entries()) {
    if (!k) continue
    const before = all[k - 1]
    const length = Math.hypot(p.x - before.x, p.y - before.y)
    for (let done = 0; done < length;) {
      done = Math.min(length, done + (done >= 30 && length - done > 60 ? Math.max(step, Math.min(40, length - done - 30)) : step))
      if (length - done < 0.5) done = length
      out.push([round(before.x + ((p.x - before.x) * done) / length), round(before.y + ((p.y - before.y) * done) / length), 0.5])
    }
  }
  return spread(out, STROKE_LIMITS.each)
}
