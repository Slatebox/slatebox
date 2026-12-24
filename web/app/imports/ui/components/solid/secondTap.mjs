// The first press on a note brings up its card, and the card may come up right under the finger: the second press of a
// double tap then landed on it, and moved its slider instead of opening the note. So for as long as a second press may
// come (the engine's view.ts, TWICE) the card takes none: one where the first was is the note's, and one anywhere else on
// the card does nothing, neither to the card nor to what lies behind it. The keyboard reaches the card all the while.
export const SECOND_TAP = { ms: 500, px: 24 }

const taps = new WeakMap()
const tapOf = (stage) => taps.get(stage) ?? taps.set(stage, {}).get(stage)

/** A note was just chosen in the view: marks the stage (solid.css), and takes the mark away again. */
export function letSecondTapThrough(stage) {
  if (!stage) return
  const tap = tapOf(stage)
  clearTimeout(tap.timer)
  stage.dataset.tapped = ''
  tap.timer = setTimeout(() => { delete stage.dataset.tapped }, SECOND_TAP.ms)
}

/** Every press on the stage, before anything in it hears of it. */
export function pressed(stage, event) {
  const tap = tapOf(stage), { clientX: x, clientY: y } = event
  if (stage.dataset.tapped !== undefined && tap.at && Math.hypot(x - tap.at.x, y - tap.at.y) > SECOND_TAP.px
    && [...stage.querySelectorAll(':scope > :is(.sb-solid-side-card, .sb-solid-foot)')].some((card) => { const box = card.getBoundingClientRect(); return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom })) { event.stopPropagation(); return }
  tap.at = { x, y }
}
