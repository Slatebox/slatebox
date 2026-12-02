// The canvas's bottom-left dock (CanvasCornerDock.jsx), as plain data: its items' order, how much of
// the canvas's foot it covers, and what the agents' pointers must keep clear of. Shared by the page
// and its tests (scripts/corner-dock.test.mjs).

/** Where each item sits in the stack, nearest Undo/Redo first (it grows upward). */
export const DOCK_ORDER = Object.freeze({
  guestSave: 10, // the guest's "save your work" card
  live: 20, // Listen to a call, its Listening bar or badge, Action items, a failure, Carry on listening
  recipes: 30, // the recipe row (CanvasRecipes): the Synced chip and "Kept up to date by N recipes", side by side
})

/**
 * From the canvas's bottom edge up to the dock's top, in px (never under the Undo/Redo row's 67px):
 * what the Pen and the agents' resting pointers keep clear of.
 */
export function dockReserve({ dockTop, innerHeight, canvasBottom = 0 }) {
  if (dockTop === null || dockTop === undefined) return 67
  const top = Number(dockTop)
  const height = Number(innerHeight)
  if (!Number.isFinite(top) || !Number.isFinite(height) || top <= 0) return 67
  return Math.max(67, Math.round(height - (Number(canvasBottom) || 0) - top))
}

/**
 * How much of the canvas's foot the bottom chrome covers, in px from the canvas element's bottom:
 * the highest top among the chrome boxes that reach into the canvas's lower half (Undo/Redo, who's
 * here, the dock), plus a margin, and never more than half the canvas. Boxes: [{ top, bottom, left,
 * right }] in viewport px; canvas: the canvas element's box. 0 when none sits there.
 */
export function chromeFootInset(boxes, canvas, margin = 8) {
  if (!canvas || !Number.isFinite(canvas.bottom) || !Number.isFinite(canvas.top)) return 0
  const middle = (canvas.top + canvas.bottom) / 2
  let top = Infinity
  for (const box of boxes || []) {
    if (!box || !(box.bottom > box.top) || !(box.right > box.left)) continue
    // Only what reaches into the canvas's lower half (a tall dock counts up to the middle).
    if (box.bottom <= middle || box.top >= canvas.bottom) continue
    top = Math.min(top, Math.max(box.top, middle))
  }
  return Number.isFinite(top) ? Math.max(0, Math.round(canvas.bottom - top + margin)) : 0
}
