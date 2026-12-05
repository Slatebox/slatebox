// A visitor on a board's edit link who has not joined yet sees the slate view-only (Canvas.jsx: a workshop slate
// is read-only for a visitor until they have joined). On a view-only slate a press on a note pans the canvas
// (the engine's PanZoom), so grabbing a card to move it slid the whole board away instead (launch walk,
// 2026-12-05: "a teammate's card drag moved the canvas"). Grabbing a note there is asking to edit: the press
// joins them, as Join to edit does, and never reaches the canvas, which stays where it is. A press on empty
// canvas still pans. Phones view slates (phoneView.mjs) and keep their pan: the page does not hold presses there.

/** Whether a press on the canvas asks to edit: the main mouse button, or one finger, on a note. */
export function pressAsksToEdit(event) {
  if (!event) return false
  if (event.type === 'mousedown' && event.button !== 0) return false
  if (event.type === 'touchstart' && event.touches?.length !== 1) return false
  if (event.type !== 'mousedown' && event.type !== 'touchstart') return false
  return Boolean(event.target?.closest?.('[data-node-id]'))
}

const PRESSES = ['mousedown', 'touchstart']

/**
 * Until `container`'s cleanup runs, a press on a note inside it calls `join` and goes no further: the capture
 * phase on the container runs before the canvas's own listeners, which never hear it. Answers the cleanup.
 */
export function joinOnNotePress(container, join) {
  if (!container?.addEventListener || typeof join !== 'function') return () => {}
  const press = (event) => {
    if (!pressAsksToEdit(event)) return
    event.stopPropagation()
    // The canvas would have taken the mouse's press (a note's drag cancels it): without that, moving on
    // selects the notes' words like a page's text. A finger's press stays the browser's (a tap still clicks).
    if (event.type === 'mousedown') event.preventDefault?.()
    join()
  }
  for (const type of PRESSES) container.addEventListener(type, press, { capture: true, passive: type !== 'mousedown' })
  return () => { for (const type of PRESSES) container.removeEventListener(type, press, { capture: true }) }
}
