// The product's default note looks (owner, 2026-11-30: "sticky notes across all of the homepage", and the app
// matches the site). Two looks, used only where nothing else names a look:
//
//   sticky  a note as a sticky note: the palette's paper (Lemon by default), dark words in Manrope, no border,
//           the post-it shadow. A new note on a slate with no preset and no note to take after, and a mind
//           map's ideas.
//   card    a deliberate shape (a flowchart's step, a drawn brief's step, a board's card): its own fill, a 2px edge
//           in a deeper shade of that fill, Manrope, a soft drop shadow. The engine's DEFAULT_CARD_LOOK is the same
//           look for a board's cards (slateboxjs/workshops/model).
//
// A person's own colours and fonts, an organisation's preset and a slate's last note always win: these only fill in
// what nothing chose. The marketing site's assets/home/note-look.js draws the same two looks.
//
// This module imports nothing, so the Mermaid modules that use it (mermaid/plan.mjs) stay plain text work the site's
// Mermaid page copies file for file (slatebox-home assets/hubs/mermaid/note-look.mjs). scripts/note-look.test.mjs
// checks its colours against the palette (note-style.mjs) and the engine.

export const NOTE_FONT = 'Manrope'
/** The sticky note's paper: the palette's Lemon (the engine's sticky preset and the app's STICKY_NOTE). */
export const STICKY_PAPER = '#fdeea6'
/** Dark words on a light note: the palette's DARK_TEXT. */
export const DARK_TEXT = '#1b1f1d'

const HEX6 = /^#([0-9a-f]{6})$/i

/** A card's edge: its fill in a deeper shade (a #rrggbb fill; anything else has no edge of its own). */
export function cardEdge(fill) {
  const m = HEX6.exec(String(fill ?? '').trim())
  if (!m) return undefined
  return '#' + m[1].match(/../g).map((h) => Math.round(parseInt(h, 16) * 0.62).toString(16).padStart(2, '0')).join('')
}

/**
 * The sticky look as an operation's style (add_nodes): the paper (or `fill`), dark words, Manrope, no border, the
 * post-it shadow.
 */
export function stickyStyle(fill = STICKY_PAPER) {
  return { backgroundColor: fill, foregroundColor: DARK_TEXT, fontFamily: NOTE_FONT, borderWidth: 0, borderOpacity: 0, effect: 'postItNote' }
}

/** The card look as an operation's style (add_nodes): `fill` with its deeper 2px edge, Manrope, a drop shadow. */
export function cardStyle(fill = STICKY_PAPER) {
  return { backgroundColor: fill, borderColor: cardEdge(fill) ?? cardEdge(STICKY_PAPER), borderWidth: 2, borderOpacity: 1, fontFamily: NOTE_FONT, effect: 'dropShadow' }
}

/**
 * The card look as a saved note's options (a slate's JSON, not an operation): rounded, `fill` with its deeper 2px
 * edge, Manrope, a drop shadow.
 */
export function cardOptions(fill = STICKY_PAPER) {
  return {
    shape: 'roundedrectangle', vectorPath: 'roundedrectangle', shapeHint: 'roundedrectangle',
    backgroundColor: fill, borderColor: cardEdge(fill) ?? cardEdge(STICKY_PAPER), borderWidth: 2, borderOpacity: 1,
    fontFamily: NOTE_FONT, filters: { vect: 'dropShadow' },
  }
}
