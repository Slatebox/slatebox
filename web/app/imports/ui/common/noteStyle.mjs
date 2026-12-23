// The look of a new note on a slate: the organisation's default preset (its first category style,
// category font and size, set on the branding page) or, without one, the default note: a sticky note
// (the palette's Lemon with dark words, Manrope at the style bar's Medium, 18px, the post-it shadow;
// owner 2026-11-30, the sticky/card look everywhere; it was white on a calm blue, DEFAULT_NOTE, which
// older slates' notes keep). One answer for every way a note is made on a fresh slate: the welcome's
// Add a note, a double-click on the canvas and the tool dock (the dock's shapes take the colours).
// Sizes are pixels, as numbers: the engine wraps and grows a note's words only for a pixel size
// (a "14pt" string is drawn on one line, past the note's edge), and the branding page's preview
// draws a preset's size in pixels too.
import { contrast } from './canvasTheme.mjs'
import { DEFAULT_SWATCHES, DARK_TEXT } from '../../api/common/note-style.mjs'
import { STICKY_OUTLINE, stickySize } from '../../api/common/sticky-shape.mjs'

export const NOTE_FONT = 'Manrope'
// The style bar's M, so a first note's size is one of its chips.
export const NOTE_SIZE = 18 // pixels

/** Black or white, whichever reads better on the colour. */
export function inkFor(background) {
  return contrast('#ffffff', background) >= contrast('#000000', background) ? '#ffffff' : '#000000'
}

/**
 * A new note's colours, font and size (in pixels), from an organisation's default preset value
 * ({ categoryStyles: [{ backgroundColor, foregroundColor }], categoryFont, categoryFontSize }).
 * A preset's font is the name of a typography setting: `fonts` maps names to font families.
 */
export function presetNoteStyle(preset, fonts = {}) {
  const first = preset?.categoryStyles?.[0]
  // No fill chosen: the sticky note (its paper, its dark words and its post-it shadow).
  const sticky = !first?.backgroundColor
  const backgroundColor = first?.backgroundColor || STICKY_NOTE.backgroundColor
  const foregroundColor = first?.foregroundColor
    || (first?.backgroundColor ? inkFor(first.backgroundColor) : STICKY_NOTE.foregroundColor)
  const font = preset?.categoryFont
  const size = Number(preset?.categoryFontSize)
  return {
    backgroundColor,
    foregroundColor,
    fontFamily: (font && (fonts[font] || font)) || NOTE_FONT,
    fontSize: size > 0 ? size : NOTE_SIZE,
    ...(sticky && { effect: STICKY_EFFECT }),
  }
}

/**
 * The team's own note look, when its preset chooses one: the colours and type a new note takes (presetNoteStyle),
 * for what the canvas does not draw itself (an import on the server, say). Undefined when the preset chooses no fill:
 * then the default look stands, as it does for a new note.
 */
export function presetLook(preset, fonts = {}) {
  const style = presetNoteStyle(preset, fonts)
  if (style.effect) return undefined
  return { backgroundColor: style.backgroundColor, foregroundColor: style.foregroundColor, fontFamily: style.fontFamily }
}

/**
 * The options for the engine's addNode: a note of the style, centred on a point, empty. The default is the sticky note
 * (the original outline, its lower left corner curling up, 160 by 150); a team's own preset makes a rounded note in its
 * colors, as it always has.
 */
export function noteAt(style, at) {
  const s = style || presetNoteStyle(null)
  if (s.effect) {
    const { width, height } = stickySize(s.fontSize)
    return {
      x: Math.round(at.x - width / 2), y: Math.round(at.y - height / 2), width, height, text: '',
      ...STICKY_OUTLINE, backgroundColor: s.backgroundColor, fontColor: s.foregroundColor,
      fontFamily: s.fontFamily, fontSize: s.fontSize, borderWidth: 0, borderOpacity: 0,
      filters: { vect: s.effect },
    }
  }
  // 160 by 68 at the default size; taller for bigger words, and past 36px wider too, so a long word
  // at a heading size (44px "Internationalization") shrinks less to fit. The engine keeps every word
  // whole and shrinks the text to fit the note (autofit), never cutting a word into letters.
  const width = Math.max(160, Math.round(s.fontSize * 4.4))
  const height = Math.max(68, Math.round(s.fontSize * 1.4 + 40))
  return {
    x: Math.round(at.x - width / 2), y: Math.round(at.y - height / 2), width, height, text: '',
    shape: 'roundedrectangle', backgroundColor: s.backgroundColor, fontColor: s.foregroundColor,
    fontFamily: s.fontFamily, fontSize: s.fontSize, borderWidth: 0,
  }
}

/**
 * The style in the tool dock's own terms (the classic note options). On a slate whose new notes are sticky notes (the
 * default), the dock's first shape is one too: no border (not the engine's grey one) and the post-it shadow.
 */
export function dockNoteStyle(style) {
  const s = style || presetNoteStyle(null)
  return {
    backgroundColor: s.backgroundColor,
    foregroundColor: s.foregroundColor,
    fontFamily: s.fontFamily,
    fontSize: s.fontSize,
    ...(s.effect && { borderWidth: 0, filters: { vect: s.effect } }),
    lineColor: '#333',
    lineWidth: 3,
  }
}

/**
 * The sticky note the tool dock's "Sticky Note" makes: the original one (sticky-shape.mjs), as big as the default note
 * for the slate's font size, in sticky yellow (the palette's Lemon) with dark text, no border and the "Sticky note"
 * effect (the post-it shadow) already on. The same colours whatever the slate's last note was.
 */
export const STICKY_NOTE = Object.freeze({
  backgroundColor: DEFAULT_SWATCHES.find((s) => s.name === 'Lemon').colour,
  foregroundColor: DARK_TEXT,
})
/** The sticky note's effect (the engine's post-it shadow). */
export const STICKY_EFFECT = 'postItNote'

/**
 * The sticky note's own options (the rest, its font and place, come from the caller). `fontSize` is
 * the size the note's words will really have (the dock copies the slate's last note's): the note is as
 * tall as the default note would be for it.
 */
export function stickyNoteLook(style, fontSize) {
  const s = style || presetNoteStyle(null)
  const size = Number(fontSize)
  const { width, height } = stickySize(size > 0 ? size : s.fontSize)
  return {
    width,
    height,
    ...STICKY_OUTLINE,
    backgroundColor: STICKY_NOTE.backgroundColor,
    foregroundColor: STICKY_NOTE.foregroundColor,
    // The engine's own name for the text colour (a copied note can carry it, and it wins).
    fontColor: STICKY_NOTE.foregroundColor,
    borderWidth: 0,
    borderOpacity: 0,
    filters: { vect: STICKY_EFFECT },
  }
}
