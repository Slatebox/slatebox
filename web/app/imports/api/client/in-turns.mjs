// Long lists drawn a few at a time (public pages TBT 3, 2026-12-12). /library drew its first 25 cards in one React
// commit (0.38 s of a phone's main thread, every card's styles written in the same task) and /courses its 43 course
// cards; on a phone two of them are on screen. The page now draws what the first screen shows, then the rest a few
// cards a task, below what is already there (nothing moves), each turn after the browser has had the thread back.
//
// MIT, no React (scripts/boot-slices.test.mjs); imports/ui/common/useInTurns.js is the hook.

/** How many to draw at first and how many more each turn: a wide window's first row, a phone's first screen and more. */
export const IN_TURNS = Object.freeze({ first: 4, step: 4 })

/** How many of `total` to draw now, `shown` having been drawn by the turns so far: never fewer than `first` (or all of a short list). */
export const shownNow = (shown, total, { first = IN_TURNS.first } = {}) => Math.min(Math.max(0, total), Math.max(shown, Math.max(1, first)))

/** How many of `total` to draw after a turn that drew `shown`. */
export const nextShown = (shown, total, step = IN_TURNS.step) => Math.min(Math.max(0, total), Math.max(0, shown) + Math.max(1, step))
