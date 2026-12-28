// What every page's first load reads about the first run (client/main.jsx, first-slate-route.mjs creationRoute): the
// browser's stored answer and whether anyone here has answered. Kept apart from first-slate.mjs (the jobs, the plans and
// the reading of their own words, about 35 KB minified with start-kind.mjs), which only the start page and the server
// read, so no page downloads the plans before its own (perf/app-eager-headroom-1217). first-slate.mjs re-exports both.

import { WORDS_MAX } from './words-limit.mjs'

export const FIRST_TEXT_LIMIT = WORDS_MAX
export const STORAGE_KEY = 'slatebox.start'

/** Whether this browser or account has answered (or skipped) the first run. */
export function hasStarted(profileStart, stored) {
  if (profileStart && typeof profileStart === 'object') return true
  if (!stored) return false
  try { const read = JSON.parse(stored); return Boolean(read && typeof read === 'object' && read.v) } catch { return false }
}
