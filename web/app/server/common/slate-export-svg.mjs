// A slate as an SVG document, on the server, for the agents' export (exports.slate,
// exports.presentation). It draws the picture show_slate's view draws (server/mcp/slate-view.mjs
// slateViewModel: each note's box, shape, colors and words, each line between two notes with its
// label and arrows) the way that view draws it (server/mcp/slate-viewer-html.mjs), as text: the
// words as paths in the canvas's own fonts (note-fonts.mjs), wrapped and fitted as the canvas does
// (note-words.mjs; a design's, design-file.mjs), since the PNG renderer has no web fonts and fetches nothing. A note's drawing is
// drawn in place, in the cleaned form the picture carries it (slate-picture.mjs); a note with no fill
// and no border draws none. A person's own pictures are not fetched: a note with one draws its box.
// Letters no font of ours holds stay text: the server's own fonts draw them in a PNG or PDF (server-letters.mjs),
// the reader's in an SVG. Nothing is added: no footer, no mark.
import pathBounds from 'svg-path-bounds'
import { ogCardMeasure, ogCardText } from '../methods/presentationCard.mjs'
import { flattenShape, parseShapePath } from 'slateboxjs/shapes'
import { boxesMeet, validBox } from '../../imports/api/common/export-layout.mjs'
import { finish } from '../../imports/api/common/steps.mjs'
import { rotatedBounds } from '../../imports/ui/components/presentations/presentationFraming.mjs'
import { familiesOf, hanLanguage, languageOf, lettersOf, mayRunWide, RIGHT_TO_LEFT } from './letters.mjs'
import { noteFont, partsOf } from './note-fonts.mjs'
import { displayText, layoutNote, plainText } from './note-words.mjs'
import { pictureFonts } from './served-fonts.mjs'
import { serverLetters } from './server-letters.mjs'
import { atPageEdge, designLays, layoutDesign } from './design-file.mjs'

export const POLYGONS = Object.freeze({
  star: [[0.5, 0], [0.618, 0.382], [1, 0.382], [0.691, 0.618], [0.809, 1], [0.5, 0.764], [0.191, 1], [0.309, 0.618], [0, 0.382], [0.382, 0.382]],
  triangle: [[0.5, 0], [1, 1], [0, 1]],
  pentagon: [[0.5, 0], [1, 0.381], [0.809, 1], [0.191, 1], [0, 0.381]],
  hexagon: [[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]],
  octagon: [[0.293, 0], [0.707, 0], [1, 0.293], [1, 0.707], [0.707, 1], [0.293, 1], [0, 0.707], [0, 0.293]],
  trapezium: [[0.2, 0], [0.8, 0], [1, 1], [0, 1]],
  parallelogram: [[0.2, 0], [1, 0], [0.8, 1], [0, 1]],
  rarrow: [[0, 0.25], [0.7, 0.25], [0.7, 0], [1, 0.5], [0.7, 1], [0.7, 0.75], [0, 0.75]],
  larrow: [[1, 0.25], [0.3, 0.25], [0.3, 0], [0, 0.5], [0.3, 1], [0.3, 0.75], [1, 0.75]],
  diamond: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]],
})

const PAD = 40
const LINE_PAD = 16
const esc = (text) => plainText(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const r = (n) => Math.round(n * 100) / 100
const f = (n) => r(n).toString()
const attrs = (pairs) => Object.entries(pairs).filter(([, v]) => v !== null && v !== undefined && v !== false).map(([k, v]) => ` ${k}="${esc(v)}"`).join('')

// How far past its box a note's border or a line's label and arrow may reach, in canvas units.
const NOTE_SLACK = 24
const LINE_SLACK = 160

/** A note's bounds as turned on the canvas. */
export function turnedBounds(node) {
  if (!node.rotate) return { x: node.x, y: node.y, width: node.w, height: node.h }
  const angle = (node.rotate * Math.PI) / 180
  const cx = node.x + node.w / 2
  const cy = node.y + node.h / 2
  const halfW = (Math.abs(node.w * Math.cos(angle)) + Math.abs(node.h * Math.sin(angle))) / 2
  const halfH = (Math.abs(node.w * Math.sin(angle)) + Math.abs(node.h * Math.cos(angle))) / 2
  return { x: cx - halfW, y: cy - halfH, width: halfW * 2, height: halfH * 2 }
}

const CURVE_STEPS = 32 // points a curve is read at: within a pixel of how far it goes, on any slate
/** Points along a line's path (absolute M L H V C Q): its corners, and a curve where it runs, not its control points, which lie far outside it. */
function pathPoints(d) {
  const out = []
  let at = [0, 0]
  for (const [, command, rest] of d.matchAll(/([MLHVCQ])([^A-Za-z]*)/g)) {
    const n = (rest.match(/-?\d*\.?\d+(?:e-?\d+)?/g) || []).map(Number)
    if (command === 'H') at = [n[n.length - 1], at[1]]
    else if (command === 'V') at = [at[0], n[n.length - 1]]
    const size = { C: 6, Q: 4 }[command] || 2
    for (let i = 0; !/[HV]/.test(command) && i + size <= n.length; i += size) {
      const row = [at]
      for (let k = i; k < i + size; k += 2) row.push([n[k], n[k + 1]])
      for (let step = 1; size > 2 && step < CURVE_STEPS; step += 1) {
        const t = step / CURVE_STEPS
        let points = row
        while (points.length > 1) points = points.slice(1).map(([x, y], k) => [points[k][0] + (x - points[k][0]) * t, points[k][1] + (y - points[k][1]) * t]) // eslint-disable-line no-loop-func
        out.push(points[0])
      }
      at = row[row.length - 1]
      out.push(at)
    }
    if (/[HV]/.test(command)) out.push(at)
  }
  return out
}

const lineBoxes = new WeakMap()
/**
 * The box a line's own path, its arrowheads and its label take up, in whole units with LINE_PAD around it, or null. Kept
 * with the line: every page of a file asks for it.
 */
function lineBox(line, a, b) {
  const had = lineBoxes.get(line)
  if (had && had.a === a && had.b === b && had.d === line.path?.d) return had.box
  const [{ d, width, labelAt, labelWidth, labelSize }] = lineGeometry({ nodes: [a, b], lines: [line] })
  const pad = Math.max(LINE_PAD, width + 4) // a thick line's own half and its arrowhead's
  let [x1, y1, x2, y2] = [Infinity, Infinity, -Infinity, -Infinity]
  const reach = (x, y, rx, ry) => {
    x1 = Math.min(x1, Math.floor(x - rx))
    y1 = Math.min(y1, Math.floor(y - ry))
    x2 = Math.max(x2, Math.ceil(x + rx))
    y2 = Math.max(y2, Math.ceil(y + ry))
  }
  for (const [x, y] of pathPoints(d)) reach(x, y, pad, pad)
  if (labelAt) reach(labelAt.x, labelAt.y, labelWidth / 2 + LINE_PAD, labelSize)
  const box = { x: x1, y: y1, width: x2 - x1, height: y2 - y1 }
  lineBoxes.set(line, { a, b, d: line.path?.d, box: validBox(box) ? box : null })
  return lineBoxes.get(line).box
}

/**
 * The box, wider where a line or its label comes closer than LINE_PAD to its edge: a line that goes
 * around the notes was cut off there. For a file of the whole slate; a presentation's pages keep the
 * presenter's own frame (pictureBounds). Whole units, so a box no line widens stays as it was.
 */
export function withLines(box, picture) {
  const byId = new Map((picture?.nodes || []).map((node) => [node.id, node]))
  let [x1, y1, x2, y2] = [box.x, box.y, box.x + box.width, box.y + box.height]
  for (const line of picture?.lines || []) {
    const [a, b] = [byId.get(line.from), byId.get(line.to)]
    const own = a && b && lineBox(line, a, b)
    if (!own) continue
    x1 = Math.min(x1, own.x)
    y1 = Math.min(y1, own.y)
    x2 = Math.max(x2, own.x + own.width)
    y2 = Math.max(y2, own.y + own.height)
  }
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 }
}

/** The notes' bounds with the canvas's 40 px margin (what Download SVG frames), or null with no notes. */
export function pictureBounds(picture, hide = null) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const node of picture?.nodes || []) {
    if (hide?.has(node.id)) continue
    const angle = ((node.rotate || 0) * Math.PI) / 180
    const cx = node.x + node.w / 2
    const cy = node.y + node.h / 2
    for (const [px, py] of [[node.x, node.y], [node.x + node.w, node.y], [node.x + node.w, node.y + node.h], [node.x, node.y + node.h]]) {
      const dx = px - cx
      const dy = py - cy
      const rx = cx + dx * Math.cos(angle) - dy * Math.sin(angle)
      const ry = cy + dx * Math.sin(angle) + dy * Math.cos(angle)
      minX = Math.min(minX, rx)
      minY = Math.min(minY, ry)
      maxX = Math.max(maxX, rx)
      maxY = Math.max(maxY, ry)
    }
  }
  if (!Number.isFinite(minX)) return null
  return { x: minX - PAD, y: minY - PAD, width: maxX - minX + 2 * PAD, height: maxY - minY + 2 * PAD }
}

// The canvas draws a named shape's border inside its box, in the shape's own measures (slateboxjs
// core/ShapeRegistry.ts): a border is as much wider as the note is larger than these, and the half of
// it outside the box is cut off.
const NATIVE = { rectangle: [100, 60], ellipse: [100, 60], circle: [100, 100], star: [100, 100], triangle: [100, 87], pentagon: [95.2, 90.5], hexagon: [100, 86.6], octagon: [100, 100], trapezium: [100, 60], parallelogram: [100, 60], rarrow: [100, 60], larrow: [100, 60], diamond: [100, 100] }
const STICKY = 'M1 1l18 0.1l-0.1 17.8s-15.5 0.4-17.6-1c-0.4-2.1-0.3-16.9-0.3-16.9z'
const DASHES = { dashed: [3, 1], dotted: [1, 1], combo: [8, 3, 1, 3] }
// (an opacity of 1 is not written)
const faint = (opacity) => (opacity === 1 ? null : opacity ?? null)
const seen = (color) => color !== 'none' && color !== 'transparent'

const bounds = new Map()
/** An outline's own bounds [x, y, w, h], or null when it cannot be read. */
function outlineBounds(d) {
  if (bounds.has(d)) return bounds.get(d)
  let box = null
  const read = (left, top, right, bottom) => (right > left && bottom > top ? [left, top, right - left, bottom - top] : null)
  try {
    const points = flattenShape(parseShapePath(d)).flat()
    const xs = points.map((p) => p[0])
    const ys = points.map((p) => p[1])
    box = read(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys))
  } catch {
    // longer than a shape someone draws by hand may be (a pen stroke): its points are read without being flattened
    try { box = read(...pathBounds(d)) } catch { /* drawn as its box */ }
  }
  // (a long outline, a pen stroke, is one note's own: kept with its note, noteSvg, not here)
  if (d.length > 8000) return box
  if (bounds.size > 500) bounds.clear()
  bounds.set(d, box)
  return box
}

const idOf = (id) => String(id).replace(/[^A-Za-z0-9-]/g, (c) => `_${c.codePointAt(0)}_`)

const stopsOf = (stops) => stops.map((stop) => `<stop${attrs({ offset: stop.offset, 'stop-color': stop.color, 'stop-opacity': stop.opacity ?? null })}/>`).join('')
function gradientDef(id, g) {
  const stops = stopsOf(g.stops)
  if (g.type === 'radial') return `<radialGradient${attrs({ id, cx: g.x, cy: g.y, r: g.radius })}>${stops}</radialGradient>`
  const angle = (g.angle * Math.PI) / 180
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const half = (Math.abs(cos) + Math.abs(sin)) / 2
  const at = (n) => Math.round(n * 1e4) / 1e4
  return `<linearGradient${attrs({ id, x1: at(0.5 - cos * half), y1: at(0.5 - sin * half), x2: at(0.5 + cos * half), y2: at(0.5 + sin * half) })}>${stops}</linearGradient>`
}

/**
 * The canvas behind the notes (picture.backdrop, slate-picture.mjs): its color, its gradient over `over` the way a page
 * paints one (slateboxjs core/containerBackground.ts), and its glows where they are on the slate. → { flat, glows }
 */
function backdropFor(picture, box, over) {
  const area = { x: f(box.x), y: f(box.y), width: f(box.width), height: f(box.height) }
  const plain = `<rect${attrs({ ...area, fill: picture?.background || '#ffffff' })}/>`
  const { gradient = null, glows = [] } = picture?.backdrop || {}
  let flat = plain
  if (gradient) {
    const [cx, cy] = [over.x + over.width / 2, over.y + over.height / 2]
    let def
    if (gradient.type === 'radial') def = `<radialGradient${attrs({ id: 'canvas-grad', gradientUnits: 'userSpaceOnUse', cx: f(cx), cy: f(cy), r: f(Math.hypot(over.width, over.height) / 2) })}>${stopsOf(gradient.stops)}</radialGradient>`
    else {
      const angle = (gradient.angle * Math.PI) / 180
      const [sin, cos] = [Math.sin(angle), Math.cos(angle)]
      const half = (Math.abs(over.width * sin) + Math.abs(over.height * cos)) / 2
      def = `<linearGradient${attrs({ id: 'canvas-grad', gradientUnits: 'userSpaceOnUse', x1: f(cx - half * sin), y1: f(cy + half * cos), x2: f(cx + half * sin), y2: f(cy - half * cos) })}>${stopsOf(gradient.stops)}</linearGradient>`
    }
    // (see-through stops show the color under them)
    flat = `<defs>${def}</defs>${plain}<rect${attrs({ ...area, fill: 'url(#canvas-grad)' })}/>`
  }
  const lit = glows.map((glow, i) => `<defs>${`<radialGradient id="canvas-glow-${i}">${stopsOf([{ offset: 0, color: glow.color, opacity: glow.opacity }, { offset: 1, color: glow.color, opacity: 0 }])}</radialGradient>`}</defs><circle${attrs({ cx: f(glow.x), cy: f(glow.y), r: f(glow.radius), fill: `url(#canvas-glow-${i})` })}/>`).join('')
  return { flat, glows: lit }
}

// The post-it shadow (the canvas's own is 4 px down, soft for 2, black at half strength): how far down, how much wider,
// how strong each layer is.
const STICKY_SHADOW = [[4, 6, 0.07], [4, 4, 0.09], [4, 2, 0.12], [3.5, 0, 0.18]]

/** A note's fill and border as the canvas draws them; nothing for a note with neither to see. */
function shapeFor(node) {
  const { x, y, w, h } = node
  if (node.opacity === 0) return ''
  let fill = node.fill || '#f0f0f0'
  // A person's own picture is not in the file: its place stays visible.
  if (node.picture && !seen(fill)) fill = '#e8eaed'
  let defs = ''
  if (node.gradient) {
    const id = `grad-${idOf(node.id)}`
    defs = `<defs>${gradientDef(id, node.gradient)}</defs>`
    fill = `url(#${id})`
  }
  const stroke = node.stroke || '#cccccc'
  const width = node.strokeWidth === null || node.strokeWidth === undefined ? 1 : node.strokeWidth
  const border = width > 0 && seen(stroke) && node.borderOpacity !== 0
    ? { stroke, 'stroke-width': width, 'stroke-opacity': faint(node.borderOpacity), 'stroke-dasharray': DASHES[node.dash]?.map((n) => f(n * width)).join(' ') ?? null }
    : null
  if (!seen(fill) && !border) return ''
  // A sticky note: its outline is in its own box (sticky-shape.mjs), so it is only moved to its place. Its shadow is drawn
  // as shapes, not as a filter: every program that opens the file shows it.
  if (node.sticky && node.path) {
    const at = (dx, dy) => `translate(${f(x + dx)} ${f(y + dy)})`
    const shadow = node.shadow ? STICKY_SHADOW.map(([dy, wide, alpha]) =>
      `<path${attrs({ d: node.path, transform: at(0, dy), fill: '#000000', stroke: '#000000', 'stroke-width': wide, 'stroke-linejoin': 'round', opacity: alpha })}/>`).join('') : ''
    const out = `${shadow}<path${attrs({ d: node.path, transform: at(0, 0), fill, ...border })}/>`
    return defs + (node.opacity === null || node.opacity === undefined || node.opacity === 1 ? out : `<g${attrs({ opacity: node.opacity })}>${out}</g>`)
  }

  const own = node.shape === 'stickynote' ? STICKY : node.shape === 'custom' ? node.path : null
  const box = own ? outlineBounds(own) : null
  let out
  if (box) {
    // A custom outline keeps its border's width and shows all of it (textBox: only those have one).
    const whole = Boolean(node.textBox)
    const path = { d: own, fill, 'fill-rule': node.evenOdd ? 'evenodd' : null, ...border, 'vector-effect': whole && border ? 'non-scaling-stroke' : null }
    out = `<svg${attrs({ x: f(x), y: f(y), width: f(w), height: f(h), viewBox: box.map(f).join(' '), preserveAspectRatio: 'none', overflow: whole ? 'visible' : null })}><path${attrs(path)}/></svg>`
  } else if (node.shape === 'roundedrectangle') {
    out = `<rect${attrs({ x: f(x), y: f(y), width: f(w), height: f(h), rx: f(Math.min(10, w / 2, h / 2)), fill, ...border })}/>`
  } else {
    const shape = NATIVE[node.shape] ? node.shape : 'rectangle'
    // One outline, drawn where the note is (its fill) and again in the shape's own measures (its border).
    const draw = (left, top, wide, tall, paint) => {
      if (shape === 'ellipse' || shape === 'circle') return `<ellipse${attrs({ cx: f(left + wide / 2), cy: f(top + tall / 2), rx: f(wide / 2), ry: f(tall / 2), ...paint })}/>`
      const points = POLYGONS[shape]
      if (points) return `<polygon${attrs({ points: points.map(([px, py]) => `${f(left + px * wide)},${f(top + py * tall)}`).join(' '), ...paint })}/>`
      return `<rect${attrs({ x: f(left), y: f(top), width: f(wide), height: f(tall), ...paint })}/>`
    }
    const [nativeW, nativeH] = NATIVE[shape]
    const side = shape === 'circle' ? Math.min(w, h) : 0
    const at = side ? [x + (w - side) / 2, y + (h - side) / 2, side, side] : [x, y, w, h]
    out = seen(fill) ? draw(...at, { fill }) : ''
    if (border) out += `<svg${attrs({ x: f(at[0]), y: f(at[1]), width: f(at[2]), height: f(at[3]), viewBox: `0 0 ${nativeW} ${nativeH}`, preserveAspectRatio: 'none' })}>${draw(0, 0, nativeW, nativeH, { fill: 'none', ...border })}</svg>`
  }
  return defs + (node.opacity === null || node.opacity === undefined || node.opacity === 1 ? out : `<g${attrs({ opacity: node.opacity })}>${out}</g>`)
}

function measure(text, size, family, weight) {
  if (!LATIN.test(text)) {
    const font = labelFont()
    const words = plainText(text).split(' ').filter(Boolean)
    return (words.reduce((sum, word) => sum + font.width(word), 0) + font.space * Math.max(0, words.length - 1)) * size
  }
  const width = ogCardMeasure({ text, size, family, weight })
  return width > 0 ? width : String(text).length * size * 0.56
}

const fontOf = (node, weight) => noteFont({ family: node.fontFamily || '', weight: weight ?? node.weight ?? (node.bold ? 700 : 400), italic: Boolean(node.italic) })

// Past this many letters a note's words are shaped a few at a time before they are laid out.
const LONG_NOTE = 1000
/** A long note's words shaped in short steps, for a caller that lets other work in between them: its layout then only adds them up. */
export function* wordSteps(node) {
  if (!(node.text?.length > LONG_NOTE)) return
  const loose = Boolean(node.letterSpacing)
  for (const [i, paragraph] of displayText(plainText(node.text), node.textTransform).split('\n').entries()) {
    const font = fontOf(node, node.textLines?.[i]?.weight ?? null)
    let letters = 0
    for (const part of paragraph.split(/\s+/).filter(Boolean).flatMap(partsOf)) {
      font.width(part, loose)
      letters += part.length
      if (letters < 200) continue
      letters = 0
      yield
    }
  }
}

// The notes and lines drawn without some of their words, which the font code could not read: → its error's message.
const wordlessItems = new WeakMap()
/** Those of a picture, of what is drawn of it so far: Map(id → its error's message). */
export const wordlessIn = (picture) => new Map([...(picture?.nodes || []), ...(picture?.lines || [])].filter((item) => wordlessItems.has(item)).map((item) => [item.id, wordlessItems.get(item)]))

const layouts = new WeakMap()
/** Where a note's words go (note-words.mjs), or null with none. Kept while the note is. */
export function layoutOf(node) {
  const had = layouts.get(node)
  if (had && had.h === node.h) return had.made
  const made = designLays(node) ? layoutDesign(node, fontOf) : layoutNote(node, fontOf)
  // (a note then drawn as tall as its words ask for is laid out the same)
  layouts.set(node, { h: made?.height ?? node.h, made })
  return made
}

const written = new WeakMap()
const wholeOf = new WeakMap() // a part of a picture (partOf) → that picture
/** The language a slate's Chinese characters are written in, when anything on it tells ('ja', 'ko', 'zh-Hans', 'zh-Hant'), found once. */
export function writtenIn(part) {
  const picture = wholeOf.get(part) ?? part
  if (!written.has(picture)) written.set(picture, hanLanguage([...(picture.nodes || []).map((node) => node.text), ...(picture.lines || []).map((line) => line.label)].filter(Boolean).join('\n')))
  return written.get(picture)
}

/**
 * A run of letters no bundled font holds, as text: set by the side it is aligned to, since only the font that draws it knows
 * its width. room: how wide it may be at most, where that font may draw it wider than it was taken to be (render-svg.mjs
 * keeps to it). around(): the language written around it, for Chinese characters that could be of several.
 */
const runOf = (text, { x, y, size, anchor = 'middle', fill, family = null, weight = 400, italic = false, spacing = 0, room = null, around = null }) =>
  `<text${attrs({ x: f(x), y: f(y), 'text-anchor': anchor === 'start' ? null : anchor, 'font-family': familiesOf(family), 'font-size': f(size), 'font-weight': weight === 400 ? null : weight, 'font-style': italic ? 'italic' : null, 'letter-spacing': spacing ? f(spacing * size) : null, 'xml:lang': languageOf(text, around), fill, 'data-room': room && mayRunWide(text) ? f(room) : null })}>${esc(text)}</text>`

const ANCHORS = { left: 'start', right: 'end' }

/** A line that reads right to left as outlines, while the design studio is on and a font of ours holds every letter of it (Hebrew): the PNG renderer has no fonts for it. null: it stays text. */
function hebrewOf(text, { x, y, size, fill, family, weight, italic, spacing }) {
  const fonts = spacing ? null : pictureFonts()
  if (!fonts) return null
  try {
    const line = fonts.line({ text, size, family: family || 'Roboto', weight, italic })
    return line && !fonts.lacks.size ? line.draw({ x: r(x), y: r(y), fill }) : null
  } catch {
    return null
  }
}
/** How wide the words of such a line are in the fonts it is outlined in: (words or spaces) => em, or null for a line that stays text. */
export function outlinedWidths(text, { family, weight, italic, spacing }) {
  const fonts = spacing ? null : pictureFonts()
  if (!fonts) return null
  const widthOf = (part) => { try { return fonts.line({ text: part, size: 1, family: family || 'Roboto', weight, italic })?.width ?? null } catch { return null } }
  if (widthOf(text) === null || fonts.lacks.size) return null
  // Plain words in such a line are drawn in its fonts too, which say nothing of them alone: so they are measured beside a letter of the line that is read from the right.
  const letter = lettersOf(text).find((one) => RIGHT_TO_LEFT.test(one) && widthOf(one) !== null)
  if (!letter) return null
  const alone = widthOf(letter), space = widthOf(`${letter} ${letter}`) - 2 * alone
  return (part) => (part.trim() ? widthOf(part) ?? widthOf(`${letter} ${part}`) - alone - space : space * part.length)
}
/** What a line of a note that is all text is set by: the side it is aligned to, and how wide it may be at most. */
export const wholeLine = (node, laid, line) => ({ anchor: ANCHORS[node.alignX] ?? 'middle', x: node.x + line.x + (node.alignX === 'left' ? 0 : node.alignX === 'right' ? line.width : line.width / 2), room: Math.max(line.width, (node.w - 10) / (laid.shrink?.scale || 1)) })

/** A note's words as paths, where the canvas draws them. A letter no bundled font holds is left as text (lacks: those letters). */
function textFor(node, shared, lacks, around, ink = null) {
  const laid = node.text ? layoutOf(node) : null
  if (!laid || node.textOpacity === 0) return ''
  let out = ''
  for (const line of laid.lines) {
    const fill = ink || line.color || node.color || '#000000'
    const { d, missing, whole, failed } = line.font.draw(line.text, node.x + line.x, node.y + line.y, line.size, node.letterSpacing || 0, shared)
    if (failed) wordlessItems.set(node, failed)
    // A face with no bold of its own is thickened, as the browser does.
    const paint = { fill, ...(line.font.bold && { stroke: fill, 'stroke-width': f(line.size / 30) }) }
    if (d) out += shared ? `<g${attrs(paint)}>${d}</g>` : `<path${attrs({ d, ...paint })}/>`
    const type = { y: node.y + line.y, size: line.size, fill, family: node.fontFamily, weight: line.weight ?? node.weight ?? (node.bold ? 700 : 400), italic: Boolean(node.italic), spacing: node.letterSpacing || 0, around }
    const drawn = whole ? hebrewOf(line.text, { ...type, x: node.x + line.x }) : null
    if ((whole && !drawn) || missing.length) for (const letter of line.font.lacks(line.text)) lacks.add(letter)
    for (const gap of missing) out += runOf(gap.text, { ...type, x: gap.x + gap.width / 2, room: gap.width })
    // A line that reads right to left, or holds only such letters, is one run set by the note's own alignment.
    if (drawn) out += drawn
    else if (whole) out += runOf(line.text, { ...type, ...wholeLine(node, laid, line) })
  }
  const { shrink } = laid
  const move = shrink ? { x: node.x + shrink.x, y: node.y + shrink.y, k: Math.round(shrink.scale * 1e4) / 1e4 } : null
  const transform = move ? `translate(${f(move.x)} ${f(move.y)}) scale(${move.k}) translate(${f(-move.x)} ${f(-move.y)})` : null
  const opacity = ink ? null : faint(node.textOpacity)
  return transform || opacity ? `<g${attrs({ transform, opacity })}>${out}</g>` : out
}

// What is kept of the drawn notes and lines of one picture, in letters: every page of a file and every step of a
// presentation shows many of the same ones. What is more is drawn again where it is shown.
const KEPT_LETTERS = 16e6
const keptOf = new WeakMap() // picture → the letters still kept of it
function keep(drawn, item, made, picture) {
  const left = (keptOf.get(picture) ?? KEPT_LETTERS) - made.svg.length
  if (left < 0) return made
  keptOf.set(picture, left)
  drawn.set(item, made)
  return made
}

const drawnNotes = new WeakMap()
const havingWords = new WeakMap()
/** The notes of a picture that have words, and how many letters, looked for once. */
export function notesWithWords(nodes) {
  if (!havingWords.has(nodes)) havingWords.set(nodes, new Map(nodes.map((node) => [node, node.text?.length ?? 0]).filter(([, letters]) => letters)))
  return havingWords.get(nodes)
}

// Past this many letters a picture holds each letter's outline once and places it (its words as outlines would be
// more than the renderer reads).
const MANY_LETTERS = 8000
const many = new WeakMap()
/** Whether a picture holds so many words that its letters are shared (see noteSvg). */
export function sharesLetters(picture) {
  if (!many.has(picture)) many.set(picture, [...notesWithWords(picture.nodes || []).values(), ...(picture.lines || []).map((line) => (line.text || line.label)?.length || 0)].reduce((sum, letters) => sum + letters, 0) > MANY_LETTERS)
  return many.get(picture)
}
/** A picture with some of another's notes, or some of them silent, drawn as that one is: in its language, its letters shared or not. */
export function partOf(picture, part) {
  many.set(part, sharesLetters(picture))
  wholeOf.set(part, wholeOf.get(picture) ?? picture)
  keptOf.set(part, keptOf.get(picture) ?? KEPT_LETTERS)
  return part
}

const alone = new WeakMap()
const wordsOnly = (item) => { if (!alone.has(item)) alone.set(item, { ...item, only: 'words' }); return alone.get(item) }
/** The words of these notes and lines (items: a Set of them) where the picture draws them, black on white, and nothing else of it. */
export const wordsAlone = (picture, items) => partOf(picture, {
  ...picture, background: '#ffffff', backdrop: null,
  nodes: picture.nodes.map((node) => (items.has(node) ? wordsOnly(node) : { ...node, only: 'place' })),
  lines: (picture.lines ?? []).filter((line) => items.has(line)).map(wordsOnly)
})

/** The bars in place of an item's words, to see which of them its picture shows (slate-words.mjs), or ''. */
const barsSvg = ({ bars, textOpacity }) => (bars?.length ? `<g${attrs({ opacity: faint(textOpacity) })}>${bars.map(({ angle, fill, d }) => `<path${attrs({ transform: angle ? `rotate(${f(angle)})` : null, d, fill })}/>`).join('')}</g>` : '')

/**
 * One note of a picture, turned as it is on the canvas: its drawing, or its shape and words. Kept while the note is.
 * → { svg, letters: of a picture that shares them, the outlines its words use (id → path data), lacks: the letters no bundled font holds }
 */
export function noteSvg(node, picture = {}) {
  const share = sharesLetters(picture)
  const had = drawnNotes.get(node)
  if (had && had.h === node.h && had.share === share) return had
  const letters = share ? new Map() : null
  const lacks = new Set()
  const turn = node.rotate ? `rotate(${f(node.rotate)} ${f(node.x + node.w / 2)} ${f(node.y + node.h / 2)})` : null
  // (a picture of a page in a conversation says only that a note holds one)
  const inside = node.only ? (node.only === 'words' ? textFor(node, letters, lacks, () => writtenIn(picture), '#000000') : '') : typeof node.drawing === 'string'
    ? node.drawing.replace('<svg', () => `<svg${attrs({ x: f(node.x), y: f(node.y), width: f(node.w), height: f(node.h) })}`)
    : shapeFor(node) + textFor(node, letters, lacks, () => writtenIn(picture))
  const svg = node.only ? `<g${attrs({ transform: turn })}>${inside}</g>` : atPageEdge(node, `<g${attrs({ transform: turn, 'data-note': node.id })}>${inside}</g>${barsSvg(node)}`)
  return keep(drawnNotes, node, { h: node.h, share, svg, letters, lacks }, picture)
}

function edgePoint(box, toward) {
  const cx = box.x + box.w / 2
  const cy = box.y + box.h / 2
  const dx = toward.x - cx
  const dy = toward.y - cy
  if (!dx && !dy) return { x: cx, y: cy }
  const sx = dx ? box.w / 2 / Math.abs(dx) : Infinity
  const sy = dy ? box.h / 2 / Math.abs(dy) : Infinity
  const s = Math.min(sx, sy)
  return { x: cx + dx * s, y: cy + dy * s }
}

function arrow(at, from, color, width) {
  const angle = Math.atan2(at.y - from.y, at.x - from.x)
  const len = 8 + width * 2
  const spread = 0.45
  const p1 = { x: at.x - len * Math.cos(angle - spread), y: at.y - len * Math.sin(angle - spread) }
  const p2 = { x: at.x - len * Math.cos(angle + spread), y: at.y - len * Math.sin(angle + spread) }
  return `<polygon${attrs({ points: [at, p1, p2].map((p) => `${f(p.x)},${f(p.y)}`).join(' '), fill: color })}/>`
}

// The letters the labels' own face holds (presentationCard.mjs); any other is drawn as a note's words are.
const LATIN = /^[\u0020-\u007e\u00a0-\u00ff\u2010-\u2027\u20ac\u2122]*$/
const labelFont = () => noteFont({ family: 'Roboto' })
/** The letters of a line's label no bundled font holds. */
export const labelLacks = (label) => (LATIN.test(label) ? [] : labelFont().lacks(plainText(label)))

const some = (n, one, many) => `${n} ${n === 1 ? one : many}`
/**
 * What a picture's file says of the letters no bundled font holds (picture.lacking, slate-picture.mjs: the notes' and the
 * line labels'): in a PNG or PDF, only of those the server's own fonts lack too; in an SVG (svg), of all, since they stay
 * text there. → a sentence, or null.
 */
export async function lettersNote(picture, { svg = false, letters = serverLetters } = {}) {
  const { notes = [], labels = [] } = picture?.lacking || {}
  if (!notes.length && !labels.length) return null
  const held = svg ? () => false : await letters()
  const [inNotes, inLabels] = [notes, labels].map((all) => all.map((missing) => [...missing].filter((letter) => !held(letter))).filter((missing) => missing.length))
  const count = inNotes.length + inLabels.length
  if (!count) return null
  const all = [...new Set([...inNotes, ...inLabels].flat())]
  const who = [inNotes.length && some(inNotes.length, 'note', 'notes'), inLabels.length && some(inLabels.length, 'line label', 'line labels')].filter(Boolean).join(' and ')
  return `${who} ${count === 1 ? 'has' : 'have'} letters or emoji that the fonts for exports do not hold (${all.slice(0, 6).join(' ')}${all.length > 6 ? ' and more' : ''}). ${svg ? 'An SVG keeps them as text, drawn by the fonts of the device that opens it.' : 'They can look different or show as empty boxes. Download from the slate in Slatebox to keep them.'}`
}
/** A label's words, their middle at x and their baseline at y. shared: the outlines of a picture of many words (see noteSvg). */
function labelWords(line, x, y, size, width, fill, shared = null, around = null) {
  if (line.hushed) return barsSvg(line)
  const { label } = line
  const failed = (error) => wordlessItems.set(line, String(error?.message ?? error))
  if (!shared && LATIN.test(label)) return ogCardText({ text: label, x: r(x - width / 2), y: r(y), size, family: 'Roboto', weight: 'normal', fill, failed })
  const text = plainText(label)
  const { d, missing, whole, failed: why } = labelFont().draw(text, x - width / 2, y, size, 0, shared)
  if (why) failed(why)
  if (whole) return runOf(text, { x, y, size, fill, family: 'Roboto', room: width, around })
  return (d ? (shared ? `<g${attrs({ fill })}>${d}</g>` : `<path${attrs({ d, fill })}/>`) : '') + missing.map((gap) => runOf(gap.text, { x: gap.x + gap.width / 2, y, size, fill, family: 'Roboto', room: gap.width, around })).join('')
}

/** The canvas's arrowhead (slateboxjs utils/markers.js): `size` long, 0.8 of that wide, its tip on the note's edge. */
function canvasArrow(tip, color) {
  const cos = Math.cos(tip.angle)
  const sin = Math.sin(tip.angle)
  const base = { x: tip.x - tip.size * cos, y: tip.y - tip.size * sin }
  const half = tip.size * 0.4
  const points = [{ x: tip.x, y: tip.y }, { x: base.x - half * sin, y: base.y + half * cos }, { x: base.x + half * sin, y: base.y - half * cos }]
  return `<polygon${attrs({ points: points.map((p) => `${f(p.x)},${f(p.y)}`).join(' '), fill: color })}/>`
}

// The canvas's own line color, and its dashes, which grow with the line (slateboxjs core/Connector.ts defaultLineColor, lineDashArray).
const CANVAS_LINE = '#666666'
const dashesOf = (dash, width) => {
  const w = Math.max(1, width)
  if (dash === 'dashed') return { 'stroke-dasharray': `${f(w * 4)} ${f(w * 3)}` }
  return dash === 'dotted' ? { 'stroke-dasharray': `0.1 ${f(w * 2.5)}`, 'stroke-linecap': 'round' } : {}
}

/**
 * A line on the path the canvas draws it on (line.path, from slateboxjs/lines: routed around the
 * boxes in its way, ends on the notes' outlines, the arrowheads' tips on their edges), with its label
 * where the canvas puts it, on the canvas's chip.
 */
function canvasLineFor(line, shared, around) {
  const color = line.color || CANVAS_LINE
  const width = line.width === null || line.width === undefined ? 3 : line.width
  let out = `<path${attrs({ d: line.path.d, fill: 'none', stroke: color, 'stroke-width': width, ...dashesOf(line.dash, width) })}/>`
  if (line.path.end) out += canvasArrow(line.path.end, color)
  if (line.path.start) out += canvasArrow(line.path.start, color)
  if (line.label && line.path.labelAt) {
    // the canvas's size: the line's labelFontSize, else 13 (slateboxjs/lines labelSize)
    const size = line.path.labelSize ?? 13
    const w = measure(line.label, size, 'Roboto', 'normal')
    const { x, y } = line.path.labelAt
    out += `<rect${attrs({ x: f(x - w / 2 - 5), y: f(y - size / 2 - 4), width: f(w + 10), height: f(size + 8), rx: 3, fill: '#ffffff', 'fill-opacity': 0.85 })}/>`
    const words = labelWords(line, x, y + size * 0.36, size, w, line.only ? '#000000' : '#333333', shared, around)
    if (line.only) return words
    out += words
  }
  return `<g${attrs({ opacity: line.opacity ?? null, 'data-line': line.id })}>${out}</g>`
}

const drawnLines = new WeakMap()
/** A line on the canvas's path, as noteSvg keeps a note. → { svg, letters } */
export function lineSvg(line, picture = {}) {
  const share = sharesLetters(picture)
  const had = drawnLines.get(line)
  if (had && had.d === line.path.d && had.share === share) return had
  const letters = share ? new Map() : null
  return keep(drawnLines, line, { d: line.path.d, share, svg: canvasLineFor(line, letters, () => writtenIn(picture)), letters }, picture)
}

function lineFor(line, byId, background, take, picture) {
  const a = byId.get(line.from)
  const b = byId.get(line.to)
  if (!a || !b) return ''
  if (line.path?.d) return take(lineSvg(line, picture))
  const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 }
  const cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 }
  const start = edgePoint(a, cb)
  const end = edgePoint(b, ca)
  const color = line.color || '#6b7280'
  const width = line.width === null || line.width === undefined ? 2 : line.width
  let d
  let c1 = start
  let c2 = end
  if (line.straight) d = `M${f(start.x)},${f(start.y)} L${f(end.x)},${f(end.y)}`
  else {
    const horizontal = Math.abs(cb.x - ca.x) >= Math.abs(cb.y - ca.y)
    c1 = horizontal ? { x: (start.x + end.x) / 2, y: start.y } : { x: start.x, y: (start.y + end.y) / 2 }
    c2 = horizontal ? { x: (start.x + end.x) / 2, y: end.y } : { x: end.x, y: (start.y + end.y) / 2 }
    d = `M${f(start.x)},${f(start.y)} C${f(c1.x)},${f(c1.y)} ${f(c2.x)},${f(c2.y)} ${f(end.x)},${f(end.y)}`
  }
  const dash = line.dash === 'dashed' ? '8 6' : line.dash === 'dotted' ? '2 5' : null
  let out = `<path${attrs({ d, fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-dasharray': dash })}/>`
  if (line.arrowEnd) out += arrow(end, c2, color, width)
  if (line.arrowStart) out += arrow(start, c1, color, width)
  if (line.label) {
    const size = line.labelSize ?? 12
    const w = measure(line.label, size, 'Roboto', 'normal')
    // The label sits on the line: a patch of the canvas behind it keeps it readable.
    out += `<rect${attrs({ x: f((start.x + end.x) / 2 - w / 2 - 3), y: f((start.y + end.y) / 2 - 4 - size), width: f(w + 6), height: f(size + 4), rx: 2, fill: background })}/>`
    const words = labelWords(line, (start.x + end.x) / 2, (start.y + end.y) / 2 - 4, size, w, line.only ? '#000000' : '#374151', null, () => writtenIn(picture))
    if (line.only) return words
    out += words
  }
  return `<g${attrs({ opacity: line.opacity ?? null })}>${out}</g>`
}

/**
 * Every line of a picture as plain geometry, for files that draw lines as their own shapes (the
 * editable PowerPoint file Save to Canva sends): the path the canvas draws (curved, elbow or
 * straight, from slateboxjs/lines), else the simple path lineFor draws; its arrowheads' tips
 * ({ x, y, angle, size }); its label where it sits, with its measured width; its color, width, dash
 * and opacity, with the same defaults as the SVG. Lines whose notes are not in the picture are left out.
 * → [{ id, from, to, d, color, width, dash, opacity, start, end, label, labelAt, labelSize, labelWidth, routed }]
 */
export function lineGeometry(picture) {
  const byId = new Map((picture?.nodes || []).map((node) => [node.id, node]))
  const out = []
  for (const line of picture?.lines || []) {
    const a = byId.get(line.from)
    const b = byId.get(line.to)
    if (!a || !b) continue
    const routed = Boolean(line.path?.d)
    const width = line.width === null || line.width === undefined ? (routed ? 3 : 2) : line.width
    const color = line.color || (routed ? CANVAS_LINE : '#6b7280')
    let d
    let start = null
    let end = null
    let labelAt = null
    if (routed) {
      d = line.path.d
      start = line.path.start || null
      end = line.path.end || null
      labelAt = line.path.labelAt || null
    } else {
      const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 }
      const cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 }
      const p0 = edgePoint(a, cb)
      const p1 = edgePoint(b, ca)
      let c1 = p0
      let c2 = p1
      if (line.straight) d = `M${f(p0.x)},${f(p0.y)} L${f(p1.x)},${f(p1.y)}`
      else {
        const horizontal = Math.abs(cb.x - ca.x) >= Math.abs(cb.y - ca.y)
        c1 = horizontal ? { x: (p0.x + p1.x) / 2, y: p0.y } : { x: p0.x, y: (p0.y + p1.y) / 2 }
        c2 = horizontal ? { x: (p0.x + p1.x) / 2, y: p1.y } : { x: p1.x, y: (p0.y + p1.y) / 2 }
        d = `M${f(p0.x)},${f(p0.y)} C${f(c1.x)},${f(c1.y)} ${f(c2.x)},${f(c2.y)} ${f(p1.x)},${f(p1.y)}`
      }
      const size = 8 + width * 2
      const tip = (at, from) => ({ x: r(at.x), y: r(at.y), size, angle: Math.atan2(at.y - from.y, at.x - from.x) })
      if (line.arrowEnd) end = tip(p1, c2.x === p1.x && c2.y === p1.y ? p0 : c2)
      if (line.arrowStart) start = tip(p0, c1.x === p0.x && c1.y === p0.y ? p1 : c1)
      labelAt = { x: r((p0.x + p1.x) / 2), y: r((p0.y + p1.y) / 2) }
    }
    const labelSize = routed ? (line.path.labelSize ?? 13) : (line.labelSize ?? 12)
    out.push({
      id: line.id,
      from: line.from,
      to: line.to,
      d,
      color,
      width,
      dash: line.dash || null,
      opacity: line.opacity ?? null,
      start,
      end,
      label: line.label || null,
      labelAt: line.label ? labelAt : null,
      labelSize,
      labelWidth: line.label ? r(measure(line.label, labelSize, 'Roboto', 'normal')) : 0,
      routed,
    })
  }
  return out
}

/**
 * The picture as an SVG document, in short steps: one note or line at a time, so a server answers others between them
 * (slate-export.mjs). Each step says how long the drawing is so far. slateSvg draws it at once.
 * @param picture slateViewModel(drawnSlate(slate))
 * @param {{frame?: {x,y,width,height}, width?: number, height?: number, hide?: Iterable<string>}} [opts]
 *   frame: the part of the slate drawn (default: every note, with a margin); width/height: the
 *   document's size in px (default the frame's); hide: notes left out (a presentation step's).
 *   over: what the canvas's gradient is spread over (default the frame; a tile's whole slate).
 *   near: for a frame that is a part of a page, { page: the page's frame, ids }: what else the page has whose letters reach into this part.
 */
export function* slateSvgSteps(picture, { frame = null, near = null, width = null, height = null, hide = null, roll = 0, over = null } = {}) {
  const hidden = new Set(hide || [])
  const box = validBox(frame) ? frame : pictureBounds(picture, hidden) || { x: 0, y: 0, width: 400, height: 300 }
  // roll (degrees): the slate is turned about the frame's centre under a level frame, as the
  // presenter's camera turns it (presentationCamera.mjs); what is drawn is what crosses the turned frame.
  const turn = Number.isFinite(roll) && roll % 360 ? roll : 0
  const reach = turn ? rotatedBounds(box, turn) : box
  const w = Number.isFinite(width) && width > 0 ? width : box.width
  const h = Number.isFinite(height) && height > 0 ? height : box.height
  const nodes = (picture?.nodes || []).filter((node) => !hidden.has(node.id))
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const background = picture?.background || '#ffffff'
  const letters = new Map()
  let length = 0
  const take = (made) => {
    for (const [id, d] of made.letters || []) {
      if (!letters.has(id)) length += d.length
      letters.set(id, d)
    }
    return made.svg
  }
  // Only what crosses the frame is drawn (a tile of a large slate holds a few of its notes): a note
  // by its turned bounds, a line by the box around its two notes, with room for borders and labels, or
  // by the box it takes up itself: one that bows far out is on pages its notes are nowhere near.
  const onPage = (b, slack, id) => !validBox(frame) || boxesMeet(b, reach, slack) || Boolean(near?.ids.has(id) && boxesMeet(b, turn ? rotatedBounds(near.page, turn) : near.page, slack))
  const crossing = (picture?.lines || []).filter((line) => {
    const a = byId.get(line.from)
    const b = byId.get(line.to)
    if (!a || !b) return false
    const x = Math.min(a.x, b.x)
    const y = Math.min(a.y, b.y)
    if (onPage({ x, y, width: Math.max(a.x + a.w, b.x + b.w) - x, height: Math.max(a.y + a.h, b.y + b.h) - y }, LINE_SLACK, line.id)) return true
    const own = lineBox(line, a, b)
    return own !== null && onPage(own, 0, line.id)
  })
  let lines = ''
  for (const line of crossing) {
    lines += lineFor(line, byId, background, take, picture)
    yield length + lines.length
  }
  // As the canvas paints them (slateboxjs core/lineLayer.ts): the frames at the back (a boundary, a
  // lane: picture.nodes[].under), then the lines, then every other note, so a line runs under the boxes
  // and stays visible over the frame it crosses.
  const shown = nodes.filter((node) => onPage(turnedBounds(node), NOTE_SLACK, node.id))
  let under = ''
  let notes = ''
  for (const node of shown) {
    const svg = take(noteSvg(node, picture))
    if (node.under) under += svg
    else notes += svg
    yield length + lines.length + under.length + notes.length
  }
  const defs = letters.size ? `<defs>${[...letters].map(([id, d]) => `<path id="${id}" d="${d}"/>`).join('')}</defs>` : ''
  const behind = backdropFor(picture, box, validBox(over) ? over : box)
  return `<svg xmlns="http://www.w3.org/2000/svg"${attrs({ viewBox: `${f(box.x)} ${f(box.y)} ${f(box.width)} ${f(box.height)}`, width: f(w), height: f(h), preserveAspectRatio: 'xMidYMid meet' })}>` +
    `<title>${esc(picture?.name || 'Slate')}</title>${defs}` +
    behind.flat +
    (turn
      ? `<g${attrs({ transform: `rotate(${f(turn)} ${f(box.x + box.width / 2)} ${f(box.y + box.height / 2)})` })}>${behind.glows}<g>${under}</g><g>${lines}</g><g>${notes}</g></g></svg>`
      : `${behind.glows}<g>${under}</g><g>${lines}</g><g>${notes}</g></svg>`)
}

export const slateSvg = (picture, options) => finish(slateSvgSteps(picture, options))
