// The font an operation may name for a note: one the operations offer (the engine's DEFAULT_FONTS), any case.
// A note made without a font (through the API or MCP) holds the engine's default stack 'Arial, sans-serif'
// (NoteDefaults), which the canvas draws in Arial, while the operations take only the font names. So a look
// copied from such a note (an import's 'Add to this slate', an agent copying what it read) names its first
// family instead of being refused ('fontFamily must be one of ...').
import { DEFAULT_FONTS } from 'slateboxjs/operations'

/** The offered font a fontFamily value names (a font, or a CSS stack by its first family); else undefined. */
export function offeredFont(family) {
  if (typeof family !== 'string' || family.length > 200) return undefined
  const primary = family.split(',')[0].replace(/['"]/g, '').trim().toLowerCase()
  return primary ? DEFAULT_FONTS.find((font) => font.toLowerCase() === primary) : undefined
}

/** A note as it is read: a font stack whose first family is offered reads as that font; anything else as it is. */
export function readableFont(family) {
  return offeredFont(family) ?? family
}
