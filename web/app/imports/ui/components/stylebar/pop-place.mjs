// Where a panel of the style bar stands (Pop, parts.jsx), and how tall it may be. Pure; every box is in the page's terms.
// The foot of the canvas belongs to the zoom slider, Undo and Redo, who is here and the + button (at most 64px of it): a panel
// ends above them, so its lowest control is never under one. A panel with no room for all of itself scrolls inside.
export const POP_FOOT = 72
export const POP_EDGE = 8
const LEAST = 200

/**
 * box: the canvas. size: { width, height } of the panel with nothing cut off. bar, anchor, note: the bar, the pressed button and
 * the selected note (or null). side: a panel that never opens straight up over its button.
 * → { left, top, maxHeight }
 */
export function placePop({ box, size, bar, anchor, note = null, side = false }) {
  const roof = box.top + POP_EDGE
  const floor = box.bottom - POP_FOOT
  const fitsX = (left) => Math.max(Math.min(left, box.right - POP_EDGE - size.width), box.left + POP_EDGE)
  const barAboveNote = !note || bar.bottom <= note.top + 1
  const plain = fitsX(side ? bar.right - size.width : anchor.left)
  // On the note's side of the bar the panel stands beside the note: whichever side has room.
  const right = (note?.right ?? bar.right) + 12
  const leftSide = (note?.left ?? bar.left) - 12 - size.width
  const beside = right + size.width <= box.right - POP_EDGE ? right : leftSide >= box.left + POP_EDGE ? leftSide : fitsX(anchor.left)
  const above = { room: bar.top - POP_EDGE - roof, left: barAboveNote ? plain : beside, up: true }
  const below = { room: floor - bar.bottom - POP_EDGE, left: barAboveNote ? beside : plain, up: false }
  // Away from the note first; a side panel level with the bar first.
  const ways = barAboveNote === side ? [below, above] : [above, below]
  const way = ways.find(({ room }) => room >= size.height) ?? (above.room > below.room ? above : below)
  // A bar in the middle of a very low window: over the bar, rather than too low to use.
  if (way.room < Math.min(size.height, LEAST)) return { left: way.left, top: Math.max(roof, floor - size.height), maxHeight: Math.max(0, floor - roof) }
  return { left: way.left, top: way.up ? bar.top - POP_EDGE - Math.min(size.height, way.room) : bar.bottom + POP_EDGE, maxHeight: way.room }
}
