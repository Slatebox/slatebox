// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Between /draw's first page (server/first-load/draw-shell.mjs, draw-page/page.entry.mjs) and the app. The first page reads
// and paints the link's diagram with no app at all; the app's bundle waits (WAITS on <html>, read by bundle-after-paint.mjs)
// until the person asks for what needs it: Edit, Share or a press on a note. Then the app starts under the same page,
// pages/DrawLink.jsx takes the link (window.sbDraw), makes the slate and opens it, and the first page goes. When the first
// page cannot do its part (a browser without workers, a script that did not arrive), the app starts at once and draws the
// link itself, as it does when a person comes back to /draw within the app.

export const DRAW_PAGE_ID = 'sb-draw'
/** On <html>: the app's bundle waits for startApp. */
export const WAITS = 'data-sb-app-waits'
export const START = 'sb-app-start'

/** Lets the app's bundle run (once: more calls do nothing). */
export function startApp(doc = document) {
  if (!doc.documentElement.hasAttribute(WAITS)) return
  doc.documentElement.removeAttribute(WAITS)
  doc.dispatchEvent(new Event(START))
}

/**
 * The link the first page holds, for the app: { draw, want, keep, problem, leave }, or null when the app draws the link
 * itself. draw: { mermaid, title }; want: 'edit' | 'share' | null, what the person asked for before the app was here;
 * keep: the app sets it to its own keep(what), for a press after that; problem(words): shown on the first page; leave():
 * takes the first page away.
 */
export const firstPage = (win = globalThis.window) => (win?.sbDraw?.draw && win.document.getElementById(DRAW_PAGE_ID) ? win.sbDraw : null)

/** Takes the first page off the screen: the app draws this one itself. */
export const dropFirstPage = (doc = globalThis.document) => { doc?.getElementById(DRAW_PAGE_ID)?.remove() }

/** Whether the first page already told the growth funnel of this visit (count.mjs): the app's beacon does not again. */
export const visitCounted = (win = globalThis.window) => win?.sbDraw?.counted === true
