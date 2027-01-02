// How a keyboard answer row looks (CheckKeys.jsx, Round2Keys.jsx): its chips, columns and sliders, and the line that says
// the keys. The row takes its colors from the strip or the panel it stands in, which sets them from the course's palette
// (key-focus.mjs keyRowVars); with no palette it stands on white, in the theme's own.

/** Hidden from sight (never from a screen reader) until something inside has focus. */
export const tucked = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', clipPath: 'inset(50%)', whiteSpace: 'nowrap' }

/** Between two chips, and two rows of them: the focused one's ring (2 off, 3 wide) touches neither its neighbor nor the words above. */
export const KEY_GAP = 0.75

/** The line that says which keys do what. */
export const keyHint = { fontSize: 12, color: (theme) => `var(--sb-key-ink, ${theme.palette.text.secondary})`, flexBasis: '100%' }

/**
 * What the row says, right after it on the page: tucked away for a screen reader, but why a key did nothing (`why`) is in
 * sight while the row is open. After the row and not in it: in a low window the row scrolls, and this stays in sight.
 */
export const keySaid = (why) => (!why ? tucked : {
  ...keyHint, fontSize: 14, px: 0.75, pb: 0.5, color: (theme) => `var(--sb-key-ink, ${theme.palette.text.primary})`,
  '[data-check-keys]:not(:focus-within) + &, [data-round2-keys]:not(:focus-within) + &': tucked,
})

/** One chip, column or slider. on: the chip has its place, or it is the column the chip is in now. */
export const keyItem = (on) => ({
  font: 'inherit', fontSize: 13, lineHeight: '20px', px: 1, py: 0.25, borderRadius: 1, cursor: 'pointer', border: '1px solid',
  borderColor: (theme) => `var(--sb-key-edge, ${on ? theme.palette.primary.main : theme.palette.text.secondary})`,
  bgcolor: on ? 'var(--sb-key-on, rgba(45,108,223,0.10))' : 'var(--sb-key-ground, #fff)',
  color: (theme) => `var(${on ? '--sb-key-on-ink' : '--sb-key-ink'}, ${theme.palette.text.primary})`,
  // the ring stands out 3:1 against the ground it is drawn on (key-focus.mjs focusRingColor), else it is the theme's own
  '&:focus-visible': { outline: '3px solid', outlineColor: (theme) => `var(--sb-focus-ring, ${theme.palette.primary.main})`, outlineOffset: 2 },
})
