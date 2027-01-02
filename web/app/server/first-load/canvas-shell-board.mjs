// A public slate's first view, in the served HTML of /canvas/<id> (canvas LCP, 2026-12-13). The shell
// (canvas-shell.mjs) painted the slate's name from the HTML, but on a slate whose first view holds a large text note the
// note the engine drew later was larger than the name, so it became the largest paint: Lighthouse mobile read LCP 9.3 s
// on TEST v2.28.0 (walk G). Now the notes themselves come in the HTML, where the
// engine will draw them: each note's box, words, basic shape and colors, and the lines between them, framed the way the
// engine frames a slate it opens (PanZoom.fit: every note in view, 50 px around them, never past 100%).
//
// Chrome counts a later paint as the largest only when it is strictly larger. Each note's words here are set a little
// larger than the engine sets them (TEXT_BIAS), so the engine's paint of the same note never beats the server's.
//
// Only the slate's notes as anyone who opens it sees them: built only for a public slate (not private, not unlisted:
// share-image.mjs publicSlate), and only their position, size, words, shape and colors. Comment notes, pictures,
// links, rules, owners and every other field stay out. A workshop slate's boards are notes on the same canvas, drawn
// from its model the way the slate's card draws them (slate-preview.mjs); a slate drawn as a board of another kind
// (a creative model that fills the page) has none.
//
// On a phone the canvas shows a workshop board another way (workshop-phone-view.mjs): its lanes one per row, at its full
// width (100% on a phone), from its top. Framed whole (a quarter of its size) the server's notes were smaller than the
// canvas's, so the canvas's paint became the largest: 9.3 s on a phone for 'Our week' (walk C, 2026-12-13). A workshop
// slate's first view carries that phone view too, and the shell shows it on a window under 600 wide. So does a slate that
// names the page a phone opens on (open-on.mjs: the design starters).
//
// MIT, runs without Meteor: server/startup.js reads the slate and canvas-shell.mjs draws what this returns.
// a workshop board's rules, which drawing its notes needs (server/main.js loads them too)
import 'slateboxjs/workshops/behaviour'
import { publicSlate } from '../common/share-image.mjs'
import { waitingIn } from '../../imports/api/common/hidden-copy.mjs'
import { groundOf, inkOnGround, isStandardInk } from '../../imports/ui/common/boardGround.mjs'
import { waitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { displayText } from '../common/note-words.mjs'
import { safeColor, slateViewModel } from '../mcp/slate-view.mjs'
import { firstBoard } from '../../imports/api/common/slate-boards.mjs'
import { slatePreview } from '../../imports/api/common/slate-preview.mjs'
import { OPEN_ON_PAD, openOnRegion } from '../../imports/api/common/open-on.mjs'
import { columnLayout, workshopOrigin } from '../../imports/api/common/workshop-look.mjs'
import { KIT_BOARD_KINDS, PHONE_VIEW, fitWidthView, phoneBoardRegion } from '../../imports/api/common/workshop-phone-view.mjs'
import * as engineModel from 'slateboxjs/workshops/model'
import { olderFill } from 'slateboxjs/operations'

/** The engine's framing (slateboxjs PanZoom.fit) and the bounds of what the HTML carries. */
export const SHELL_BOARD = Object.freeze({
  padding: 50, // PanZoom.fit's padding around the notes, in slate units
  maxNotes: 120, // notes drawn (the largest, when a slate has more); the framing still counts every note
  maxText: 240, // characters of a note's words
  maxTotalText: 9000, // characters of words in all
  maxLines: 150,
  maxPath: 12000, // characters of line paths in all
  maxLayoutNotes: 400, // past this many notes the lines are not laid out (the notes still are)
  textBias: 1.06, // the words' size over the engine's own, so the engine's paint is never strictly larger
  headerPx: 64, // the app's header over the canvas (Canvas.jsx: height calc(100% - 64px))
})

// The note fields the first view reads: this file, slate-view.mjs slateViewModel, the engine's line layout
// (slateboxjs/lines lineNotesOf) and, on a workshop slate, workshop-look.mjs (the card look follows the slate's first
// note). Nothing else of a note comes off the database, so a very large slate (long comment threads, artwork, rules,
// history) does not slow the page's first byte. A note's artwork (svgContent) is the one field the line layout reads
// that is left out: it can run to tens of KB a note, and without it the first view's lines meet such a note's shape
// instead of its box (the canvas, drawn a moment later, has it). That a note holds one (artwork.fit) is read, so the
// first view leaves its place empty for the drawing instead of showing a gray box there.
// One list for every first view drawn here, a course's stops too (course-shell-read.mjs): a field the drawing starts to read is
// added in this one place.
const NOTE_FIELDS = Object.freeze(['id', 'x', 'y', 'xPos', 'yPos', 'width', 'height', 'text', 'shape', 'shapeHint', 'vectorPath',
  'backgroundColor', 'borderColor', 'borderWidth', 'borderStyle', 'fontColor', 'foregroundColor', 'fontSize', 'fontFamily',
  'fontWeight', 'fontStyle', 'textXAlign', 'textYAlign', 'lineHeight', 'rotate', 'opacity', 'image', 'isComment', 'hidden',
  'groupId', 'filters.vect', 'textInset.left', 'textTransform', 'borderOpacity', 'artwork.fit', 'styleRole'])
/** The note fields and lines drawnSlate draws from, as the paths of a find projection. */
export const DRAWN_NOTE_PATHS = Object.freeze([...NOTE_FIELDS.map((field) => `nodes.options.${field}`), 'nodes.relationships.associations'])
// A further board's id is 'b' and its number (slate-boards.mjs nextBoardId; numbers are never given out twice): its model
// and its place, never its undo history or trades.
const FURTHER_BOARDS = Array.from({ length: 63 }, (_, i) => `b${i + 2}`)

/**
 * The Slates fields server/startup.js reads for the first view (a find projection): the public-slate rule, the canvas
 * color, a workshop's place, age and model (never its undo history), and only NOTE_FIELDS of each note and its lines.
 */
export const SHELL_BOARD_FIELDS = Object.freeze(Object.fromEntries([
  'options.isPublic', 'options.isPrivate', 'options.isUnlisted', 'options.containerStyle.backgroundColor', 'options.workshopOrigin', 'options.openOn',
  'created', 'projectId', 'creative.model', 'creative.cards', 'creative.learn',
  ...FURTHER_BOARDS.flatMap((id) => [`boards.${id}.model`, `boards.${id}.origin`, `boards.${id}.cards`, `boards.${id}.learn`]),
  ...DRAWN_NOTE_PATHS,
].map((path) => [path, 1])))

// The engine's defaults for a note (slateboxjs Node.ts) where the stored note has none.
const NOTE_DEFAULTS = Object.freeze({ width: 100, height: 60, fontSize: 14, fill: '#f0f0f0', stroke: '#cccccc', color: '#000000' })

// Shapes as clip paths (the same outlines the slate viewer draws, slate-viewer-html.mjs POLYGONS).
const POLYGONS = Object.freeze({
  star: [[50, 0], [61.8, 38.2], [100, 38.2], [69.1, 61.8], [80.9, 100], [50, 76.4], [19.1, 100], [30.9, 61.8], [0, 38.2], [38.2, 38.2]],
  triangle: [[50, 0], [100, 100], [0, 100]],
  pentagon: [[50, 0], [97.6, 38.1], [79.4, 100], [20.6, 100], [2.4, 38.1]],
  hexagon: [[25, 0], [75, 0], [100, 50], [75, 100], [25, 100], [0, 50]],
  octagon: [[29.3, 0], [70.7, 0], [100, 29.3], [100, 70.7], [70.7, 100], [29.3, 100], [0, 70.7], [0, 29.3]],
  trapezium: [[20, 0], [80, 0], [100, 100], [0, 100]],
  parallelogram: [[20, 0], [100, 0], [80, 100], [0, 100]],
  rarrow: [[0, 25], [70, 25], [70, 0], [100, 50], [70, 100], [70, 75], [0, 75]],
  larrow: [[100, 25], [30, 25], [30, 0], [0, 50], [30, 100], [30, 75], [100, 75]],
  diamond: [[50, 0], [100, 50], [50, 100], [0, 50]],
})

// The engine wraps and fits a note's words inside the shape's inscribed area (Node.ts shapeTextInset).
export function textInset(shape) {
  const name = String(shape || '')
  if (name.includes('diamond')) return 0.6
  if (name.includes('triangle')) return 0.55
  if (name.includes('star')) return 0.5
  if (name.includes('ellipse') || name.includes('circle')) return 0.82
  return 1
}

// The corner of a rounded box the engine draws for a board's columns, headings, counts and cards (model.ts roundedBox),
// in slate units, or 0 for any other outline: the box is then drawn with the corners the canvas draws.
const ROUND_BOX = /^M ([\d.]+) 0 H [\d.]+ Q [\d.]+ 0 [\d.]+ ([\d.]+) V [\d.]+ Q [\d. ]+ H [\d.]+ Q [\d. ]+ V [\d.]+ Q [\d. ]+ Z$/
export function boxCorner(path) {
  const found = typeof path === 'string' && path.length < 200 ? ROUND_BOX.exec(path) : null
  return found && found[1] === found[2] ? Math.min(200, Number(found[1])) : 0
}

// The faces a note may be drawn in here: the app's own (public/fonts/fonts.css) and the usual system ones, by name.
// Anything else is drawn in a plain face of its kind (never a name the page has no face for).
const KNOWN_FACES = new Set(['manrope', 'inter', 'space grotesk', 'fraunces', 'ibm plex mono', 'abril fatface', 'anton', 'pt sans', 'caveat', 'courier prime', 'lora',
  'arial', 'helvetica', 'georgia', 'times new roman', 'times', 'courier new', 'courier', 'verdana', 'tahoma', 'trebuchet ms', 'system-ui'])
const GENERIC = new Set(['sans-serif', 'serif', 'monospace', 'cursive'])
export function fontStack(family) {
  const names = String(family || '').split(',').map((name) => name.trim().replace(/^["']|["']$/g, '').trim().toLowerCase()).filter(Boolean)
  const known = names.filter((name) => KNOWN_FACES.has(name) && /^[a-z0-9 -]{1,40}$/.test(name))
  const kindOf = () => {
    if (names.some((name) => /mono|courier/.test(name))) return 'monospace'
    if (names.some((name) => /serif/.test(name) && !/sans/.test(name))) return 'serif'
    return 'sans-serif'
  }
  const generic = names.find((name) => GENERIC.has(name)) || kindOf()
  const quoted = known.map((name) => (name === 'system-ui' ? name : `'${name.replace(/\b\w/g, (c) => c.toUpperCase())}'`))
  if (!quoted.length) quoted.push('Arial')
  return [...new Set([...quoted, generic])].join(',')
}

const finite = (value, fallback) => (Number.isFinite(Number(value)) && value !== null && value !== '' ? Number(value) : fallback)
const round = (n) => Math.round(n * 10) / 10
// a note's size as the engine reads it (Node.ts: options.width || 100, options.height || 60), capped like the view's
const sizeOf = (o) => ({
  w: Math.min(20000, Number(o.width) > 0 ? Number(o.width) : NOTE_DEFAULTS.width),
  h: Math.min(20000, Number(o.height) > 0 ? Number(o.height) : NOTE_DEFAULTS.height),
})
// a note's words without control characters (a newline stays: the engine starts a line there)
const plainWords = (value, max) => [...String(value ?? '').replace(/\r\n?/g, '\n')]
  .filter((ch) => ch === '\n' || (ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) !== 127)).join('').slice(0, max)

// A note's fill: a plain color, or an older gradient's first color ("a-b", "90-a-b").
function fillOf(value) {
  if (typeof value !== 'string') return null
  if (/^(none|transparent)$/i.test(value.trim())) return 'transparent'
  return safeColor(value) || safeColor(olderFill(value).stops[0]?.color) || null
}

const clear = (color) => color === 'none' || color === 'transparent'
/** A note the canvas shows nothing for: no words, and neither a fill nor a border to see. */
const unseen = (note) => !note.text.trim() && (note.opacity === 0 || (note.fill && clear(note.fill) && !note.gradient &&
  ((note.stroke && clear(note.stroke)) || note.strokeWidth === 0 || note.borderOpacity === 0)))

// A slate's notes as the shell draws them, in slate units (not yet shifted to a framed area): what the engine draws of
// each note anyone sees as words, the lines between them, and the box of every note the engine draws (`box`, which a
// fit frames). `visible(x, w)`: whether a note at x, w wide may be in the first view (left out, every note may). `hidden`:
// the notes a board shows only once it is answered, which keep their place and are not drawn.
export function drawnSlate(slate, limits, visible = () => true, hidden = waitingNotes(slate)) {
  const stored = (Array.isArray(slate.nodes) ? slate.nodes : []).filter((node) => node?.options && node.options.id !== undefined && node.options.id !== null)
  // The framing counts every note the engine will draw (comment notes too: the engine draws them on the slate).
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const { options: o } of stored) {
    const x = finite(o.x ?? o.xPos, 0) // the engine reads x before the v1 xPos (compat.ts v1NodeToV2)
    const y = finite(o.y ?? o.yPos, 0)
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    const { w, h } = sizeOf(o)
    maxX = Math.max(maxX, x + w)
    maxY = Math.max(maxY, y + h)
  }
  if (!Number.isFinite(minX) || maxX - minX > 2e5 || maxY - minY > 2e5) return null

  const raw = new Map(stored.map((node) => [String(node.options.id).slice(0, 128), node.options]))
  const laidOut = stored.length <= limits.maxLayoutNotes
  // (measure: where an outline holds its words is not drawn here, so it is not worked out)
  const view = slateViewModel(laidOut ? slate : { ...slate, nodes: stored.map((node) => ({ options: node.options })) }, { measure: 0, outlines: 0, own: true })
  // Notes anyone sees as words on the slate; never a comment note, never a picture.
  const candidates = view.nodes.filter((note) => {
    const o = raw.get(note.id)
    return o && !hidden.has(o.id) && !o.isComment && !o.artwork && !note.picture && !unseen(note) && note.w > 0 && note.h > 0 && visible(finite(o.x ?? o.xPos, 0), sizeOf(o).w)
  })
  // (nor a note with no words, fill or border: a holder the canvas shows nothing for)
  // The largest first when there are too many (they decide the largest paint), drawn in the slate's own order.
  const kept = new Set((candidates.length > limits.maxNotes ? [...candidates].sort((a, b) => b.w * b.h - a.w * a.h).slice(0, limits.maxNotes) : candidates).map((note) => note.id))
  let budget = limits.maxTotalText
  const notes = []
  for (const note of candidates) {
    if (!kept.has(note.id)) continue
    const o = raw.get(note.id)
    const words = displayText(plainWords(o.text, Math.min(limits.maxText, Math.max(0, budget))).trim(), note.textTransform)
    budget -= words.length
    const fontSize = Math.min(300, Math.max(4, finite(o.fontSize, NOTE_DEFAULTS.fontSize)))
    const inset = textInset(String(o.shape || note.shape || 'rectangle').toLowerCase())
    const size = sizeOf(o)
    notes.push({
      x: finite(o.x ?? o.xPos, 0),
      y: finite(o.y ?? o.yPos, 0),
      w: round(size.w),
      h: round(size.h),
      text: words,
      shape: note.shape,
      ...(note.sticky && { outline: note.path, shadow: note.shadow === true }),
      ...(!note.sticky && boxCorner(o.vectorPath) > 0 && { corner: boxCorner(o.vectorPath) }),
      fill: fillOf(o.backgroundColor) ?? NOTE_DEFAULTS.fill,
      stroke: note.stroke ?? NOTE_DEFAULTS.stroke,
      strokeWidth: note.borderOpacity === 0 ? 0 : note.strokeWidth ?? 1,
      dash: note.dash,
      color: note.color ?? NOTE_DEFAULTS.color,
      fontSize: round(fontSize * limits.textBias),
      font: fontStack(o.fontFamily),
      bold: note.bold,
      italic: note.italic,
      alignX: o.textXAlign === 'left' || o.textXAlign === 'right' ? o.textXAlign : 'center',
      alignY: note.alignY,
      // words set from the left stand in from it as the canvas sets them (Node.ts placeArea)
      ...(o.textXAlign === 'left' && Number(o.textInset?.left) > 0 && { inset: round(Math.min(0.5, Number(o.textInset.left)) * size.w) }),
      // the engine wraps the words to the shape's inscribed width, less 14 px (Node.ts wrapTextToWidth)
      wrap: round(Math.max(24, size.w * inset - 14) * limits.textBias),
      rotate: note.rotate || 0,
      opacity: note.opacity,
      under: note.under,
    })
  }
  const lines = []
  let pathBudget = limits.maxPath
  for (const line of view.lines) {
    if (lines.length >= limits.maxLines) break
    const d = line.path?.d
    if (typeof d !== 'string' || !/^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]+$/.test(d) || d.length > pathBudget) continue
    pathBudget -= d.length
    lines.push({ d, color: line.color ?? '#5f6b66', width: line.width ?? 2, dash: line.dash, opacity: line.opacity })
  }
  return { box: { minX, minY, maxX, maxY }, notes, lines, background: view.background }
}

// The chrome's ink: a color, or a theme variable's fallback ('var(--slatebox-board-title, #1f3d33)'), else the title's own.
function inkOf(value) {
  const fallback = /^var\(--[\w-]+,\s*([^()]+|[a-z]+\([^()]*\))\)$/i.exec(String(value ?? '').trim())?.[1]
  return safeColor(value) || safeColor(fallback) || '#1f3d33'
}

// The same where it can be read on the slate's own background color, all that this view shows of it (boardGround.mjs).
const titleInk = (value, containerStyle) => (isStandardInk(value) && inkOnGround(inkOf(value), groundOf(containerStyle, 'color'))?.ink) || inkOf(value)

// The notes moved so the framed area's top-left corner (ox, oy) is 0, 0.
const shifted = (notes, ox, oy) => notes.map((note) => ({ ...note, x: round(note.x - ox), y: round(note.y - oy) }))

export { KIT_BOARD_KINDS }
// The width a phone's first view is laid out for when the window's own is not known yet (the narrowest common phone):
// a board whose box fits it is shown at 100% on every phone, as the canvas shows it.
const PHONE_WIDTH = 360

/**
 * A workshop slate's first view on a phone, framed as the canvas frames it there (useWorkshopOnCanvas, with
 * workshop-phone-view.mjs): the lanes one per row, the board with its title row and legend at its full width, from its
 * top. Null for a board drawn by a kit, or one this build cannot draw. `region` is the box the shell's script fits to
 * the window's width (PanZoom.fitWidth, fitWidthView), relative to the area's top-left corner like the notes.
 */
function phoneBoardOf(input, limits) {
  // (the first board still on the slate: its first may be deleted, slate-boards.mjs)
  const board = firstBoard(input), workshop = board?.model.workshop
  if (!workshop) return null
  try {
    const origin = board.origin ?? workshopOrigin(input.options, Array.isArray(input.nodes) ? input.nodes : [])
    const framed = phoneBoardRegion(workshop, { origin, viewWidth: PHONE_WIDTH, columnLayout, model: engineModel })
    if (!framed) return null
    const { region, size, chromeOptions } = framed
    const preview = slatePreview(input, { layout: (model) => columnLayout(PHONE_WIDTH, model) })
    if (!preview.drawnFromModel) return null
    // Only what can be in the first view across: a phone's window is under 600 wide, centered on the board.
    const half = Math.max(PHONE_VIEW.under / 2, region.width / 2 + PHONE_VIEW.pad)
    const middle = region.x + region.width / 2
    const drawn = drawnSlate({ ...preview, options: { ...preview.options, containerStyle: input.options.containerStyle } }, limits,
      (x, w) => x < middle + half && x + w > middle - half, waitingIn(input))
    if (!drawn?.notes.length) return null
    // The board's name, where its title row draws it (its legend's chips stay the canvas's).
    const title = engineModel.boardChromeShapes(workshop, size, chromeOptions()).find((shape) => shape.t === 'text' && shape.role === 'board-title')
    const name = title && plainWords(title.text, 120).replace(/\s+/g, ' ').trim()
    const titleSize = Math.min(60, Math.max(8, finite(title?.size, 18)))
    const label = name ? { x: origin.x + finite(title.x, 0), y: origin.y + finite(title.y, 0) - titleSize, text: name,
      fontSize: round(titleSize * limits.textBias), color: titleInk(title.color, input.options.containerStyle) } : null
    let minX = region.x
    let minY = region.y
    let maxX = region.x + region.width
    let maxY = region.y + region.height
    for (const item of label ? [...drawn.notes, { x: label.x, y: label.y, w: 0, h: 0 }] : drawn.notes) {
      minX = Math.min(minX, item.x)
      minY = Math.min(minY, item.y)
      maxX = Math.max(maxX, item.x + item.w)
      maxY = Math.max(maxY, item.y + item.h)
    }
    const ox = Math.floor(minX)
    const oy = Math.floor(minY)
    return {
      w: round(maxX - ox),
      h: round(maxY - oy),
      ox,
      oy,
      region: { x: round(region.x - ox), y: round(region.y - oy), width: round(region.width), height: round(region.height) },
      pad: PHONE_VIEW.pad,
      notes: shifted(drawn.notes, ox, oy),
      lines: drawn.lines,
      title: label ? { ...label, x: round(label.x - ox), y: round(label.y - oy) } : null,
    }
  } catch {
    return null
  }
}

/** The first view on a phone of a slate that names the page it opens on: that page at the window's width (open-on.mjs). */
function phonePageOf(slate, limits, hidden) {
  const region = openOnRegion(slate)
  if (!region) return null
  // Only the notes across that page: the pages stand side by side.
  const drawn = drawnSlate(slate, limits, (x, w) => x < region.x + region.width && x + w > region.x, hidden)
  if (!drawn?.notes.length) return null
  const ox = Math.floor(Math.min(region.x, ...drawn.notes.map((note) => note.x)))
  const oy = Math.floor(Math.min(region.y, ...drawn.notes.map((note) => note.y)))
  return {
    w: round(Math.max(region.x + region.width, ...drawn.notes.map((note) => note.x + note.w)) - ox),
    h: round(Math.max(region.y + region.height, ...drawn.notes.map((note) => note.y + note.h)) - oy),
    ox,
    oy,
    region: { x: round(region.x - ox), y: round(region.y - oy), width: round(region.width), height: round(region.height) },
    pad: OPEN_ON_PAD,
    notes: shifted(drawn.notes, ox, oy),
    lines: drawn.lines,
    title: null,
  }
}

/**
 * The first view of a public slate as the shell draws it, or null (nothing to draw: not public, a board of its own, no
 * notes). Coordinates are relative to the framed area's top-left corner, in slate units; `w` and `h` are its size. A
 * workshop slate has its phone view too (`phone`, phoneBoardOf), the one the shell shows on a window under 600 wide, and
 * so has a slate that names the page it opens on (phonePageOf).
 */
export function canvasShellBoard(input, limits = SHELL_BOARD) {
  if (!input || !publicSlate(input)) return null
  const kind = input.creative?.model?.kind
  if (kind && kind !== 'workshop') return null
  let slate = input
  if (kind === 'workshop') {
    try {
      const preview = slatePreview(input)
      if (!preview.drawnFromModel) return null
      // the preview's white card background is the card's, not the canvas's
      slate = { ...preview, options: { ...preview.options, containerStyle: input.options.containerStyle } }
    } catch {
      return null
    }
  }
  const drawn = drawnSlate(slate, limits, undefined, waitingIn(input))
  if (!drawn?.notes.length) return null
  const { minX, minY, maxX, maxY } = drawn.box
  const pad = limits.padding
  const phone = kind === 'workshop' ? phoneBoardOf(input, limits) : phonePageOf(slate, limits, waitingIn(input))
  const ox = minX - pad
  const oy = minY - pad
  return {
    w: round(maxX - minX + pad * 2),
    h: round(maxY - minY + pad * 2),
    ox: round(ox),
    oy: round(oy),
    background: drawn.background,
    notes: shifted(drawn.notes, ox, oy),
    lines: drawn.lines,
    ...((kind === 'workshop' || phone) && { phone }),
  }
}

export const esc = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
const JUSTIFY = { left: 'flex-start', center: 'center', right: 'flex-end' }
const ALIGN = { top: 'flex-start', middle: 'center', bottom: 'flex-end' }

export function noteHtml(note) {
  const box = [`left:${note.x}px`, `top:${note.y}px`, `width:${note.w}px`, `min-height:${note.h}px`,
    `justify-content:${JUSTIFY[note.alignX]}`, `align-items:${ALIGN[note.alignY] || 'center'}`]
  if (note.inset) box.push(`padding-left:${round(5 + note.inset)}px`)
  if (note.rotate) box.push(`transform:rotate(${round(note.rotate)}deg)`)
  const polygon = POLYGONS[note.shape]
  const bg = [`background:${note.fill}`]
  // A sticky note's own outline (sticky-shape.mjs), its shadow on the box around it (a clipped shape casts none).
  if (note.outline) {
    bg.push(`clip-path:path('${note.outline}')`)
    if (note.shadow) box.push('filter:drop-shadow(0 4px 2px rgba(0,0,0,.5))')
  } else if (polygon) bg.push(`clip-path:polygon(${polygon.map(([x, y]) => `${x}% ${y}%`).join(',')})`)
  else {
    if (note.shape === 'ellipse' || note.shape === 'circle') bg.push('border-radius:50%')
    else if (note.corner) bg.push(`border-radius:${note.corner}px`)
    else if (note.shape === 'roundedrectangle') bg.push(`border-radius:${round(Math.min(12, note.w / 4, note.h / 4))}px`)
    if (note.strokeWidth > 0 && note.stroke) bg.push(`border:${round(Math.min(note.strokeWidth, 20))}px ${note.dash || 'solid'} ${note.stroke}`)
  }
  if (note.opacity !== null && note.opacity !== undefined) bg.push(`opacity:${note.opacity}`)
  const words = [`font-size:${note.fontSize}px`, `width:${note.wrap}px`, `color:${note.color}`, `font-family:${note.font}`, `text-align:${note.alignX}`]
  if (note.bold) words.push('font-weight:700')
  if (note.italic) words.push('font-style:italic')
  const text = note.text ? `<span style="${esc(words.join(';'))}">${esc(note.text)}</span>` : ''
  return `<div class="sb-n" style="${esc(box.join(';'))}"><i style="${esc(bg.join(';'))}"></i>${text}</div>`
}

// A framed area's lines (in slate units, under the notes) and its notes.
export function linesHtml(lines, area) {
  return lines.length
    ? `<svg class="sb-l" aria-hidden="true" width="${area.w}" height="${area.h}" viewBox="${area.ox} ${area.oy} ${area.w} ${area.h}">`
      + lines.map((line) => `<path d="${esc(line.d)}" stroke="${esc(line.color)}" stroke-width="${round(Math.min(line.width, 40))}"`
        + `${line.dash ? ` stroke-dasharray="${line.dash === 'dotted' ? '2 4' : '8 6'}"` : ''}${line.opacity !== null && line.opacity !== undefined ? ` opacity="${line.opacity}"` : ''}/>`).join('')
      + '</svg>'
    : ''
}
function areaHtml(area, attributes) {
  const under = area.notes.filter((note) => note.under).map(noteHtml).join('')
  const over = area.notes.filter((note) => !note.under).map(noteHtml).join('')
  const title = area.title
    ? `<b class="sb-t" style="${esc(`left:${area.title.x}px;top:${area.title.y}px;font-size:${area.title.fontSize}px;color:${area.title.color}`)}">${esc(area.title.text)}</b>`
    : ''
  return `<div ${attributes} data-w="${area.w}" data-h="${area.h}" style="width:${area.w}px;height:${area.h}px">${under}${linesHtml(area.lines, area)}${over}${title}</div>`
}

/**
 * The board's HTML: the framed area (sized here, placed by the shell's script), lines under the notes, the notes. With a
 * phone view, both: the shell's script keeps the one for the window (under 600 wide, the phone's) before the first paint,
 * and the stylesheet shows only that one should the script not run. The phone's carries the box its script fits to the
 * window's width (`data-fit`: x, y, width, height, padding; workshop-phone-view.mjs fitWidthView).
 */
export function canvasShellBoardHtml(board) {
  if (!board?.notes?.length) return ''
  const phone = board.phone?.notes?.length ? board.phone : null
  const wide = areaHtml(board, phone ? 'class="sb-canvas-world sb-d"' : 'class="sb-canvas-world"')
  const narrow = phone
    ? areaHtml(phone, `class="sb-canvas-world sb-p" data-fit="${[phone.region.x, phone.region.y, phone.region.width, phone.region.height, phone.pad].join(' ')}"`)
    : ''
  return `<div class="sb-canvas-view">${wide}${narrow}</div>`
}

/**
 * How the shell's script frames the board in the window (PanZoom.fit): scale to fit the area under the header, never
 * past 1, centered. Kept here so the arithmetic is tested; the script is the same expression.
 */
export function shellFit(view, board) {
  const scale = Math.min(view.w / board.w, view.h / board.h, 1)
  return { scale, x: (view.w - board.w * scale) / 2, y: (view.h - board.h * scale) / 2 }
}

/**
 * How the shell's script frames a phone view in the window: as the canvas shows a board on a phone (PanZoom.fitWidth,
 * workshop-phone-view.mjs fitWidthView), its box at the window's width, never past 1, from its top. Returns the area's
 * scale and where its top-left corner goes; the script is the same expression.
 */
export function shellPhoneFit(view, phone) {
  const { scale, x, y } = fitWidthView(phone.region, view, phone.pad, 1)
  return { scale, x: -x * scale, y: -y * scale }
}
