// How wide a line of a page's words comes out, for the design check on the server (actions/designs.mjs): with the font files
// the server draws with (common/note-fonts.mjs), so a design just made, or changed by an agent, is checked like one a canvas
// has laid out.
import { noteFont } from '../common/note-fonts.mjs'

const weightOf = ({ fontWeight }) => (fontWeight === 'bold' ? 700 : Number(fontWeight) || 400)
const fontFor = (options) => noteFont({ family: options.fontFamily ?? '', weight: weightOf(options), italic: options.fontStyle === 'italic' })

/** (line, the note's options, size) → its width in slate units. */
export function designMeasure(line, options, size) {
  const font = fontFor(options)
  const words = String(line).split(' ')
  // letters stand apart by a share of their size (slateboxjs core/Typography.ts letterSpacing)
  return (words.reduce((sum, word) => sum + (word ? font.width(word, Boolean(options.letterSpacing)) : 0), 0) + (words.length - 1) * font.space + [...String(line)].length * (Number(options.letterSpacing) || 0)) * size
}

/** How far a line's letters reach up and down from its middle at a size, or null when no font here is the one they are in. */
export function designReach(line, options, size) {
  const reach = fontFor(options).reach(String(line), Boolean(options.letterSpacing))
  return reach && { up: reach.up * size, down: reach.down * size }
}
