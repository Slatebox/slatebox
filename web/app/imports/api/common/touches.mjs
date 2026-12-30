// What a slate remembers of its last saves (`recentTouches`, server/slate-save-core.mjs): which notes and settings each one touched, for
// a page that has it open; and beside that `words`, which the server's own rule reads (server/common/late-words.mjs). Pure.

/** How long `lost` counts, from the server's time as it was kept (`since`). It is looked at every hour (server/touches-meteor.js): gone within three days. */
export const TOUCH_KEPT_MS = 69 * 60 * 60 * 1000

/** Whether it still counts. One that does not say since when does not. */
export const stillKept = (lost, now) => Number.isFinite(lost?.since) && now - lost.since < TOUCH_KEPT_MS

const without = ({ lost, ...one }) => one // eslint-disable-line no-unused-vars
/** The touches with what still counts; the same list where that is all of it. */
export function tidyTouches(touches, now) {
  if (!Array.isArray(touches)) return touches
  const past = (one) => Boolean(one?.lost) && !stillKept(one.lost, now)
  if (!touches.some((touch) => touch?.words?.some?.(past))) return touches
  return touches.map((touch) => (touch?.words?.some?.(past) ? { ...touch, words: touch.words.map((one) => (past(one) ? without(one) : one)) } : touch))
}

/** A slate as a page or a file has it: which saves touched what. */
export function withPageTouches(slate) {
  if (!Array.isArray(slate?.recentTouches) || !slate.recentTouches.some((touch) => touch && 'words' in touch)) return slate
  return { ...slate, recentTouches: slate.recentTouches.map(({ words, ...touch }) => touch) } // eslint-disable-line no-unused-vars
}
