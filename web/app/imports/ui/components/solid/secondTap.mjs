// The first press on a note brings up its card, and the card may come up right under the finger: the second press of a
// double tap then landed on it, and moved its slider instead of opening the note. So the card lets presses through to
// the view for as long as a second one may come (the engine's view.ts, TWICE). The keyboard reaches it all the while.
export const SECOND_TAP_MS = 500

const waiting = new WeakMap()
/** A note was just chosen in the view: marks the stage (solid.css), and takes the mark away again. */
export function letSecondTapThrough(stage) {
  if (!stage) return
  clearTimeout(waiting.get(stage))
  stage.dataset.tapped = ''
  waiting.set(stage, setTimeout(() => { delete stage.dataset.tapped }, SECOND_TAP_MS))
}
