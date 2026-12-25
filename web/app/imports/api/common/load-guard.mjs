// Whether a page says its engine has the load guard: it opens a slate it can't draw a note of with all its lines
// (keep-lines.mjs, which has the rule for pages without it). Apart from that rule, because every page's first load asks this
// of the changes kept on the device (offline-slates.mjs), and only the canvas needs the rest.
export const LOAD_GUARD = 1

/** Whether a page says its engine has the load guard. */
export const hasLoadGuard = (value) => typeof value === 'number' && Number.isFinite(value) && value >= LOAD_GUARD
