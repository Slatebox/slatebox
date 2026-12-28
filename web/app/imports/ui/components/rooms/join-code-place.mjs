// Where the presenter's own screen shows a room's code large (JoinCodeWindow.jsx), right after "Let people join": whole in
// sight, as large as the place allows, and where it covers least of the notes. Pure: scripts/rooms-code-in-sight.test.mjs.
// Every box is { left, top, right, bottom } in screen pixels.

/** A code smaller than this is hard to scan from a few steps away: it then takes the whole window rather than the canvas. */
export const LEAST_QR = 240
/** The most it takes: over the canvas, and over a presentation (a room looks at that from further away). */
const MOST_QR = 420, MOST_QR_PRESENTING = 560
/** The window around the code: its edges; its heading, and the typed code with its address, each as far from the code as the other. */
export const EDGE = 24
export const HEADING = 40, GAP = 8, LETTERS = 88
const PAD = 16
export const WORDS = 2 * PAD + HEADING + 2 * GAP + LETTERS
const AWAY = 16 // from what is around it

const real = (box) => Boolean(box) && [box.left, box.top, box.right, box.bottom].every(Number.isFinite) && box.right > box.left && box.bottom > box.top
const sizeIn = (area, most) => Math.floor(Math.min(most, area.right - area.left - 2 * AWAY - 2 * EDGE, area.bottom - area.top - 2 * AWAY - WORDS))
const covered = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))

/**
 * screen: the browser window. canvas: the part of it the slate, or the presentation, is seen in (beside the chat, over the
 * presenter's bar). notes: the notes in sight. → { left, top, width, height, qr }
 */
export function codeWindowAt({ screen, canvas = null, notes = [], presenting = false }) {
  const most = presenting ? MOST_QR_PRESENTING : MOST_QR
  const inCanvas = real(canvas) && sizeIn(canvas, most) >= LEAST_QR
  const area = inCanvas ? canvas : screen
  const qr = Math.max(0, sizeIn(area, most)), width = qr + 2 * EDGE, height = qr + WORDS
  const across = { left: area.left + AWAY, middle: (area.left + area.right - width) / 2, right: area.right - AWAY - width }
  const down = { top: area.top + AWAY, middle: (area.top + area.bottom - height) / 2, bottom: area.bottom - AWAY - height }
  // The middle, unless another place covers less; over a presentation the right, so that the step is still seen beside it.
  const places = [['middle', 'middle'], ['right', 'middle'], ['left', 'middle'], ['right', 'top'], ['left', 'top'], ['middle', 'top'], ['right', 'bottom'], ['left', 'bottom'], ['middle', 'bottom']]
    .slice(presenting ? 1 : 0)
  let best = null
  for (const [x, y] of places) {
    const left = Math.round(across[x]), top = Math.round(down[y]), at = { left, top, right: left + width, bottom: top + height }
    const cost = notes.reduce((sum, note) => sum + (real(note) ? covered(at, note) : 0), 0)
    if (!best || cost < best.cost) best = { left, top, cost }
  }
  return { left: best.left, top: best.top, width, height, qr }
}
