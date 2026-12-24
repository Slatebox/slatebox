// Where a wide canvas shows a board: all of it, in the middle of what is left above the row at the canvas's foot, never
// past 100% (useWorkshopOnCanvas.js fits it; a phone's board is phoneBoardFrame). No DOM here.

/** The room the zoom control's row takes at the canvas's foot, in px. */
export const FOOT_ROW = 28

/**
 * The canvas-shaped region (slate units) that shows `box`, and its zoom.
 * @param {{ box: object, width: number, height: number, room: number, here?: object, notice?: object|null }} input
 *   box: what is shown (slate units); width, height: the canvas in px; room: the px left free all round;
 *   here: the canvas's box on the screen; notice: the cookie notice's box on the screen, null while nobody can see it.
 */
export function wideBoardView({ box, width: w, height: h, room, here = null, notice = null }) {
  const place = foot => {
    const scale = Math.min(1, (w - room * 2) / box.width, (h - room * 2 - foot) / box.height)
    return { scale, foot, region: { x: box.x + box.width / 2 - w / scale / 2, y: box.y + box.height / 2 - (h - foot) / 2 / scale, width: w / scale, height: h / scale } }
  }
  const view = place(FOOT_ROW)
  if (!notice || !here) return view
  // A cookie notice not yet answered lies over a corner of the canvas. Keep clear of it only when the board would reach
  // under it, and only while that leaves some canvas for the board.
  const right = here.left + (box.x + box.width - view.region.x) * view.scale
  const bottom = here.top + (box.y + box.height - view.region.y) * view.scale
  const foot = Math.max(FOOT_ROW, here.bottom - notice.top + 12)
  return notice.left < right + 8 && notice.top < bottom + 8 && foot < h - room * 2 ? place(foot) : view
}
