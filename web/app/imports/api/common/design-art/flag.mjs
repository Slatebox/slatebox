// Whether drawings belong to a design on this server: kinds of art, the design's own colors and hand, picture slots, and
// "Your drawings". Part of the design studio, so it follows the studio's one setting (design/flag.mjs); asking for a new
// drawing, in the pane or the chat, has a switch of its own below that (design/parts.mjs drawingsHere). Pure.
import { designHere, designOn } from '../design/flag.mjs'
import { drawingsHere } from '../design/parts.mjs'

export const DESIGN_ART_OFF = 'Drawings for a design are not turned on on this server.'

export { designOn as designArtOn, designHere as designArtHere }

/** "Share my fox drawing with my team" is about a drawing the person keeps, never the slate's own sharing (asks.mjs KEPT). */
export const aboutKeptDrawing = (message) => drawingsHere() && /^(?:please\s+)?(?:share|unshare|stop sharing) my .{2,60} drawing\b/i.test(String(message ?? '').trim())

/**
 * What the note bar offers for a note, where drawings are on: 'draw' for a picture slot that waits, 'change' for one that
 * holds a drawing (one that wears the design's colors too; an infographic's own pieces are changed with their page).
 */
export function artOffer(o) {
  if (!o || o.isLocked || !drawingsHere()) return null
  if (o.svgContent && o.artwork && !o.sbPart && !o.part) return 'change'
  return o.slot === 'picture' || o.slot === 'logo' ? 'draw' : null
}
