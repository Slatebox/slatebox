// The card scale (owner 2026-12-17: "ensure all cards are well balanced"). Every card-like surface (a bottom bar, a
// toast or offer, a corner card, an inline card, a dialog's card) takes its padding, gaps, radius, border, shadow and
// width from here, through one primitive (imports/ui/components/cards/BalancedCard.jsx), so each one is balanced the
// same way:
//   - the same padding on every side (a bar: the same left and right, the same top and bottom);
//   - the close X inline on the title's first line, centered on it, its glyph as far from the edge as the words are
//     from the other edge (the button's own room hangs into the padding: CLOSE_HANG);
//   - title, words and actions on one left edge, the actions in one row, the main one first;
//   - lines of about 45-75 characters (MAX_WIDTH at 14-15 px words);
//   - one radius, one border and one shadow.
// Plain numbers in px, no React: the server's painted bar (server/first-load/arch-bar-shell.mjs) uses them too, and so
// does the balance check (scripts/card-balance.test.mjs).

export const CARD = Object.freeze({
  pad: 16, // a card's padding, every side
  padDense: 12, // a small card's (an embed's, an inline card in a chat)
  tightX: 12, // a phone's one-line corner card (the save card): left and right
  tightY: 8, // and top and bottom, so it stays under 12% of a phone's height
  tightGap: 4, // its title line to its one row of buttons
  tightLine: 24, // its title line
  barPadX: 12, // a one-row bar's left and right
  barPadY: 8, // a one-row bar's top and bottom
  gap: 8, // between a row's items, and between the title and the words
  actionsGap: 12, // above the actions row
  radius: 12,
  maxWidth: 440, // ~60 characters a line at 14 px
  barMaxWidth: 880,
  borderColor: 'rgba(15, 23, 42, 0.12)',
  shadow: '0 8px 24px rgba(15, 23, 42, 0.14), 0 1px 3px rgba(15, 23, 42, 0.10)',
  close: 36, // the close button: a real target (a 20 px glyph in 8 px of room), 44 px on a touch phone (TAP)
  barLine: 30, // a bar's row: its small buttons' height
  dialogPad: 24, // a dialog's left and right (MUI's), and its actions' foot: the words' and the buttons' edges agree
  dialogFoot: 16, // under a dialog's buttons: the room above its title
  closeGlyph: 20,
})

// A touch phone's tap target (muiThemes.js PHONE_TAP, PHONE_TAP_MIN): the close button grows to it there, and hangs
// further into the padding so its glyph keeps its place.
export const TAP_QUERY = '@media (pointer: coarse) and (max-width:599.95px)'
export const TAP = 44

/** How far the close button hangs into the padding, so its glyph (not its button) lines up with the padding. */
export const CLOSE_HANG = (CARD.close - CARD.closeGlyph) / 2

/** The title row's line height, in px, for a title of `fontSize` (MUI subtitle2/body2 at 1.43-1.5). */
export const titleLine = (fontSize = 15) => Math.round(fontSize * 1.45)

/**
 * The close button's top margin (negative) so it sits centered on a title line `line` px tall: its center on the
 * line's center. A 36 px button on a 22 px line hangs 7 px above it.
 */
export const closeTopMargin = (line = titleLine(), size = CARD.close) => Math.min(0, -Math.round((size - line) / 2))

/** On a touch phone: how far the 44 px button hangs to the right. */
export const TAP_HANG = (TAP - CARD.closeGlyph) / 2

/**
 * The phone corner card's close button (variant tight): a 44 px target in the card's top-right corner, its glyph
 * TIGHT_HANG from the right edge (= tightX, the words' room on the left), centered on the title line.
 */
export const TIGHT_HANG = (TAP - CARD.closeGlyph) / 2
export const tightCloseTop = () => Math.round(CARD.tightY + CARD.tightLine / 2 - TAP / 2)
