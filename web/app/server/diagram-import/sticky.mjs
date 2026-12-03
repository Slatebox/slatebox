// A whiteboard photo's notes as Slatebox sticky notes (owner, 2026-12-02: "on the snap a photo of a whiteboard -
// let's ensure that sticky note styles are used always"). The one look every picture import uses, whichever way
// the picture came in (Ask Slatebox, the + menu's import, /new, the phone, the MCP tool, exec or the API all
// reach slates.importDiagram, and so vision.mjs modelOf):
//
//   - The agent only says what each thing on the board is (its role: a sticky note, a frame, a label written
//     straight on the board, or a drawn shape) and, for a sticky, its color by name. Arrows are lines, never notes.
//   - This module turns that into the look, deterministically: a sticky is the + menu's Sticky Note (the rounded
//     note, no border, the post-it shadow, dark Manrope words: note-look.mjs stickyStyle), its paper the palette's
//     swatch for the color the photo shows (yellow when none is named or the color is unclear), every sticky of
//     one picture the same size, its words centered. A label is plain words on the canvas (the engine's text
//     preset). A frame keeps the frame look graph.mjs gives every import.
//
// Data, not code: the colors, the size and the text settings are below, used by every entry point. Pure.
import { DARK_TEXT, stickyStyle } from '../../imports/api/common/note-look.mjs'
import { DEFAULT_SWATCHES } from '../../imports/api/common/note-style.mjs'

const swatch = (name) => DEFAULT_SWATCHES.find((s) => s.name === name).colour

/**
 * The sticky colors the agent may name, each the palette's swatch a sticky of that color is drawn in. Green is
 * Sage, not Mint: Mint sits too close to Sky for a board's green and blue notes to be told apart at a glance.
 */
export const STICKY_COLORS = Object.freeze({
  yellow: swatch('Lemon'),
  orange: swatch('Peach'),
  pink: swatch('Blush'),
  purple: swatch('Lilac'),
  blue: swatch('Sky'),
  green: swatch('Sage'),
})
export const STICKY_COLOR_NAMES = Object.freeze(Object.keys(STICKY_COLORS))
export const DEFAULT_STICKY_COLOR = 'yellow'

/** What a thing on the board is: the agent says it (draw_diagram's role); lines are the board's arrows. */
export const SHAPE_ROLES = Object.freeze(['sticky', 'frame', 'label', 'shape'])
/** What the picture is: a whiteboard (every note a sticky), a diagram made in a tool, or a document. */
export const PICTURE_SOURCES = Object.freeze(['whiteboard', 'diagram', 'document'])

/** The sticky note's size and words: square paper, one size for every sticky of a picture, words centered. */
export const STICKY_SIZE = Object.freeze({ min: 180, max: 320, step: 20, fontSize: 18, gap: 24 })
const STICKY_TEXT = Object.freeze({ fontSize: STICKY_SIZE.fontSize, textXAlign: 'middle', textYAlign: 'middle' })
export const STICKY_SHAPE = 'roundedrectangle'

/** A label written straight on the board: words with no paper (the engine's text preset). */
export const LABEL_STYLE = Object.freeze({ backgroundColor: '#ffffff', foregroundColor: DARK_TEXT, opacity: 0, borderOpacity: 0, borderWidth: 0, textOpacity: 1, fontSize: 20, fontFamily: 'Manrope', effect: null })

// Hue ranges (degrees) for a fill the agent gave as hex with no color name: the nearest sticky color.
const HUES = [[15, 'pink'], [40, 'orange'], [70, 'yellow'], [170, 'green'], [250, 'blue'], [300, 'purple'], [361, 'pink']]

/** The sticky color name for a hex fill, by its hue (a grey, white or unreadable fill is yellow, the default). */
export function stickyColorOfHex(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex ?? '').trim())
  if (!m) return DEFAULT_STICKY_COLOR
  const [r, g, b] = m[1].match(/../g).map((h) => parseInt(h, 16) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const chroma = max - min
  // A grey or near-white fill names no color: the sticky stays yellow.
  if (chroma < 0.08) return DEFAULT_STICKY_COLOR
  let hue
  if (max === r) hue = ((g - b) / chroma) % 6
  else if (max === g) hue = (b - r) / chroma + 2
  else hue = (r - g) / chroma + 4
  hue = (hue * 60 + 360) % 360
  return HUES.find(([upTo]) => hue < upTo)[1]
}

/** The color a sticky is drawn in: the name the agent gave, else the nearest to its hex fill, else yellow. */
export function stickyColorOf({ color, fill } = {}) {
  const name = String(color ?? '').trim().toLowerCase()
  if (Object.hasOwn(STICKY_COLORS, name)) return name
  return fill ? stickyColorOfHex(fill) : DEFAULT_STICKY_COLOR
}

/** The sticky look as an operation's style: the + menu's Sticky Note in that color, its words centered. */
export function stickyNoteStyle(colorName = DEFAULT_STICKY_COLOR) {
  const fill = STICKY_COLORS[colorName] ?? STICKY_COLORS[DEFAULT_STICKY_COLOR]
  return { ...stickyStyle(fill), ...STICKY_TEXT }
}

// A sticky's words as noteSize (mermaid/layout.mjs) lays them out: about 11 wide a letter, 28 a row, 24 of margin a side.
const LETTER = 11
const ROW = 28
const MARGIN = 48

/** The side of a square sticky that holds these words, from min up to max in steps (a long word needs a wide line). */
export function stickySide(text) {
  const words = String(text ?? '')
  const longestWord = Math.max(0, ...words.split(/\s+/).map((w) => w.length)) * LETTER
  for (let side = STICKY_SIZE.min; side < STICKY_SIZE.max; side += STICKY_SIZE.step) {
    const inner = side - MARGIN
    if (longestWord > inner) continue
    const rows = words.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil((line.length * LETTER) / inner)), 0)
    if (rows * ROW + MARGIN <= side) return side
  }
  return STICKY_SIZE.max
}

/** One size for every sticky of a picture: the side the wordiest one needs. */
export function stickySideFor(texts) {
  return Math.max(STICKY_SIZE.min, ...texts.map(stickySide))
}

/**
 * Whether a checked draft shape is drawn as a sticky, a label or as it was drawn ('shape'). Frames are frames.
 * On a whiteboard every note is a sticky, whatever shape the agent read; elsewhere only what it called a sticky.
 */
export function lookOf(shape, source) {
  if (shape.frame) return 'frame'
  if (shape.role === 'label') return 'label'
  if (shape.role === 'sticky' || source === 'whiteboard') return 'sticky'
  return 'shape'
}
