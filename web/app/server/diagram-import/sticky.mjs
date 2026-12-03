// A whiteboard photo's notes as Slatebox sticky notes (owner, 2026-12-02: "on the snap a photo of a whiteboard -
// let's ensure that sticky note styles are used always"). The one look every picture import uses, whichever way
// the picture came in (Ask Slatebox, the + menu's import, /new, the phone, the MCP tool, exec or the API all
// reach slates.importDiagram, and so vision.mjs modelOf):
//
//   - The agent only says what each thing on the board is (its role: a sticky note, a frame, a label written
//     straight on the board, or a drawn shape) and, for a sticky, its color by name. Arrows are lines, never notes.
//   - This module turns that into the look, deterministically: a sticky is the + menu's Sticky Note, taken from
//     the definition the + menu itself uses (noteStyle.mjs stickyNoteLook: its shape, no border, the post-it
//     shadow, dark words, the new-note font), its paper the vivid sticky color the photo shows (yellow when none is
//     named or the color is unclear), every sticky of one picture the same size, as big as the photo drew them, its
//     words centered. A label is words on the canvas (the engine's text preset), the board's title clearly larger
//     than its headings, both sized from the stickies. A frame keeps the frame look graph.mjs gives every import,
//     its heading at the top as large as the board's other headings.
//
// Data, not code: the colors, the sizes and the text settings are below, used by every entry point. Pure.
import { FRAME_STYLE } from '../../imports/api/common/mermaid/plan.mjs'
import { presetNoteStyle, stickyNoteLook } from '../../imports/ui/common/noteStyle.mjs'

/** The + menu's Sticky Note (the tool dock's own definition, addNote.js), and the font a new note is in. */
export const MENU_STICKY = Object.freeze(stickyNoteLook(null))
const NEW_NOTE_FONT = presetNoteStyle(null).fontFamily

/**
 * The sticky colors the agent may name: the vivid papers of real sticky pads, not the palette's pastels. Each holds
 * the sticky's dark words at 7:1 or more (WCAG AAA) and stands well apart from every other (CIE76 30 or more), so a
 * board's colors read as they did on the wall.
 */
export const STICKY_COLORS = Object.freeze({
  yellow: '#ffe14d',
  orange: '#ffa245',
  pink: '#ff8ac2',
  purple: '#c09cff',
  blue: '#4fc4ff',
  green: '#6fdc5f',
})
export const STICKY_COLOR_NAMES = Object.freeze(Object.keys(STICKY_COLORS))
export const DEFAULT_STICKY_COLOR = 'yellow'

/** What a thing on the board is: the agent says it (draw_diagram's role); lines are the board's arrows. */
export const SHAPE_ROLES = Object.freeze(['sticky', 'frame', 'label', 'shape'])
/** What the picture is: a whiteboard (every note a sticky), a diagram made in a tool, or a document. */
export const PICTURE_SOURCES = Object.freeze(['whiteboard', 'diagram', 'document'])

/**
 * The sticky note's size and words: square paper, one size for every sticky of a picture (from min to max in steps),
 * words centered at fontSize at least, larger on a larger sticky (words of the side, as a marker writes on a
 * real sticky: about a sixth of it, up to maxFontSize) when they fit.
 */
export const STICKY_SIZE = Object.freeze({ min: 180, max: 320, step: 20, fontSize: 18, maxFontSize: 48, words: 0.15, gap: 24 })
export const STICKY_SHAPE = MENU_STICKY.vectorPath

/**
 * The words written on the board, sized from its stickies' side as a photo of one shows them: a heading (a column's
 * or an area's) about a quarter of it, the board's title about a third, so a 220 sticky has 51px headings and a 73px
 * title (its words 33px).
 */
export const HEADING_SCALE = Object.freeze({ heading: 0.23, title: 0.33 })
export const headingSize = (side) => Math.round(side * HEADING_SCALE.heading)
export const titleSize = (side) => Math.round(side * HEADING_SCALE.title)

/** A label written straight on the board: words with no paper (the engine's text preset), at a heading's size. */
export const LABEL_STYLE = Object.freeze({ backgroundColor: '#ffffff', foregroundColor: MENU_STICKY.foregroundColor, opacity: 0, borderOpacity: 0, borderWidth: 0, textOpacity: 1, fontSize: 20, fontFamily: NEW_NOTE_FONT, effect: null })
export function labelStyle(fontSize = LABEL_STYLE.fontSize) {
  return { ...LABEL_STYLE, fontSize }
}

/** A label's box for its words at a size: wide enough for its longest line, a line tall per line, a margin round it. */
export function labelBox(text, fontSize = LABEL_STYLE.fontSize) {
  const lines = String(text ?? '').split('\n')
  const longest = Math.max(1, ...lines.map((l) => l.length))
  return { width: Math.ceil(longest * fontSize * 0.62) + 32, height: lines.length * Math.round(fontSize * 1.35) + 16 }
}

/** A board's frame (a column, an area): the frame look, its heading centered at its top in the new-note font, heading-sized. */
export function boardFrameStyle(fontSize) {
  return { ...FRAME_STYLE, fontFamily: NEW_NOTE_FONT, fontSize, textXAlign: 'middle', textYAlign: 'top' }
}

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

/**
 * The sticky look as an operation's style: the + menu's Sticky Note (MENU_STICKY: no border, its effect, its dark
 * words) in that color, the new-note font, its words centered at fontSize.
 */
export function stickyNoteStyle(colorName = DEFAULT_STICKY_COLOR, fontSize = STICKY_SIZE.fontSize) {
  const fill = STICKY_COLORS[colorName] ?? STICKY_COLORS[DEFAULT_STICKY_COLOR]
  return {
    backgroundColor: fill,
    foregroundColor: MENU_STICKY.foregroundColor,
    fontFamily: NEW_NOTE_FONT,
    borderWidth: MENU_STICKY.borderWidth,
    borderOpacity: MENU_STICKY.borderOpacity,
    effect: MENU_STICKY.filters.vect,
    fontSize,
    textXAlign: 'middle',
    textYAlign: 'middle',
  }
}

// A sticky's words as noteSize (mermaid/layout.mjs) lays them out at 18px: about 11 wide a letter, 28 a row, 24 of
// margin a side; at another size, letters and rows in proportion.
const LETTER = 11
const ROW = 28
const MARGIN = 48

/** Whether these words fit a square sticky of this side at this size. */
export function stickyFits(text, side, fontSize = STICKY_SIZE.fontSize) {
  const words = String(text ?? '')
  const letter = (LETTER * fontSize) / STICKY_SIZE.fontSize
  const inner = side - MARGIN
  if (Math.max(0, ...words.split(/\s+/).map((w) => w.length)) * letter > inner) return false
  const rows = words.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil((line.length * letter) / inner)), 0)
  return rows * ((ROW * fontSize) / STICKY_SIZE.fontSize) + MARGIN <= side
}

/** The side of a square sticky that holds these words at 18px, from min up to max in steps (a long word needs a wide line). */
export function stickySide(text) {
  for (let side = STICKY_SIZE.min; side < STICKY_SIZE.max; side += STICKY_SIZE.step) if (stickyFits(text, side)) return side
  return STICKY_SIZE.max
}

/**
 * One size for every sticky of a picture: the side the wordiest one needs, and at least the size the board gives them
 * (drawn: as the photo drew them, or as their columns have room for, on the slate; rounded to a step).
 */
export function stickySideFor(texts, drawn = 0) {
  const asDrawn = Number.isFinite(drawn) && drawn > 0 ? Math.round(drawn / STICKY_SIZE.step) * STICKY_SIZE.step : 0
  return Math.min(STICKY_SIZE.max, Math.max(STICKY_SIZE.min, asDrawn, ...texts.map(stickySide)))
}

/** The words' size on stickies of this side: words of it (18 to 48), smaller until every sticky's words fit. */
export function stickyFontFor(texts, side) {
  const largest = Math.min(STICKY_SIZE.maxFontSize, Math.max(STICKY_SIZE.fontSize, Math.round(side * STICKY_SIZE.words)))
  const sizes = Array.from({ length: largest - STICKY_SIZE.fontSize + 1 }, (_, k) => largest - k)
  return sizes.find((size) => texts.every((t) => stickyFits(t, side, size))) ?? STICKY_SIZE.fontSize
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
