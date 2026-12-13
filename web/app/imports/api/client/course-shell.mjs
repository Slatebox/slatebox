// The course player's side of the course shell (server/first-load/course-shell.mjs: a course's first stop in the HTML of
// /library/<slug>/play). Loaded with the player's own chunks, never with the app's start (page-drawn.mjs keeps only what
// the start needs: hasCourseShell, for the hand-off's safety net and the enterprise chunk's wait).
//
// MIT, no Meteor, no React (scripts/course-cold.test.mjs).
import { hasCourseShell, pageDrawn } from './page-drawn.mjs'

/** Whether the course shell is still up: served, and the player has not drawn its own first stop yet. */
export const courseShellUp = (doc = globalThis.document) => hasCourseShell(doc) && !pageDrawn(doc)

/**
 * Resolves once the page is drawn (at once when it already is, or the page has no class list to watch). The course
 * player's reads no first stop needs (the item's summary for its poster and library demand) wait for it on a course
 * served with its shell, so they never queue on the live link ahead of the enrollment and the course slate.
 */
export function whenPageDrawn(doc = globalThis.document) {
  const root = doc?.documentElement ?? null
  const Watch = doc?.defaultView?.MutationObserver
  if (!root?.classList || pageDrawn(doc) || typeof Watch !== 'function') return Promise.resolve()
  return new Promise((resolve) => {
    const watch = new Watch(() => { if (pageDrawn(doc)) { watch.disconnect(); resolve() } })
    watch.observe(root, { attributes: true, attributeFilter: ['class'] })
  })
}

