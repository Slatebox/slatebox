// Keyboard focus on a course stop (Slatebox Learn), pure so the player and the tests share one answer.
//
//   focusRingColor(palette)  the color a focused control's ring is drawn in over the era's second ground (the check
//                            strip, the keyboard answer row's panel): its accent when that stands out at least 3:1
//                            against the ground (WCAG 2.2 non-text contrast), else its ink, else white or black. The
//                            theme's dark green ring (#254b3b) on a dark era's panel was about 1.3:1 (TEST keyboard
//                            walk K2, 2026-12-06): a chip's focus showed only by its fill.
//   keyAnswerable(board)     whether the stop's board is answered from the keyboard row (CheckKeys.jsx: a board of
//                            columns; Round2Keys.jsx: a line or a tree). Such a board's own notes leave the tab order:
//                            Enter on one only selected it (K3), and the row is the way to answer.
//   sliderName(marker, part)  a held marker's slider names it once (its value is in aria-valuetext): "OpenAI is
//                            founded", never "OpenAI is founded: OpenAI is founded" (K4); a range's three sliders name
//                            their part ("Low end"), inside a group that names the marker.
//   keysOnScreen(beat)       whether the keyboard row may show: the camera is at the stop's rest or past it, never on an
//                            approach beat that still frames the chapter card before the board (K5).
import { contrastRatio } from './course-script.mjs'
import { keyboardStage } from './check-keyboard.mjs'
import { axisKeyStage, round2KeyMode, treeKeyStage } from './round2-keyboard.mjs'

/** The least contrast a focus ring has against the ground it is drawn on. */
export const FOCUS_CONTRAST = 3
const HEX = /^#[0-9a-fA-F]{6}$/

/** The ring's color over the palette's second ground (bg2), or null with no palette (the theme's own ring). */
export function focusRingColor(palette) {
  const ground = palette?.bg2
  if (!HEX.test(String(ground || ''))) return null
  const own = [palette.accent, palette.ink].find((color) => HEX.test(String(color || '')) && contrastRatio(color, ground) >= FOCUS_CONTRAST)
  if (own) return own
  return contrastRatio('#ffffff', ground) >= contrastRatio('#000000', ground) ? '#ffffff' : '#000000'
}

/** The CSS custom property a strip or a panel sets for the rings inside it. */
export const FOCUS_RING_VAR = '--sb-focus-ring'

/** Whether a board has a keyboard answer row (the same test CheckKeys and Round2Keys draw by, with no answer yet). */
export function keyAnswerable(board) {
  if (!board || typeof board !== 'object') return false
  try {
    const mode = round2KeyMode(board)
    if (mode === 'axis') return Boolean(axisKeyStage(board)?.chips?.length)
    if (mode === 'tree') return Boolean(treeKeyStage(board)?.chips?.length)
    return Boolean(keyboardStage(board, { placements: [] })?.chips?.length)
  } catch {
    return false
  }
}

/** The presenter's beat as the course bar has it ({ beat, beats, rest }): the keyboard row shows from the rest on. */
export function keysOnScreen(beat) {
  if (!beat || !(Number(beat.beats) > 1)) return true
  const rest = Number.isInteger(beat.rest) && beat.rest >= 0 ? beat.rest : 0
  return Number(beat.beat) >= rest
}

/** A keyboard slider's accessible name: the part of a range, else the marker itself, said once. */
export function sliderName(marker, part = null) {
  const which = String(part ?? '').trim()
  return which || String(marker ?? '').trim()
}
