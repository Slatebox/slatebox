// The page's boot splash (client/main.html #sb-boot) and a page whose code is still loading. The splash hides once the app
// has drawn anything, and on most pages that is the header alone: the space under it stood empty until the page's code
// came (/library/<slug>/slate: 0.4 s between the splash and the page's own loading mark, 2026-12-24). So while a route's
// code loads (RouteLoading.jsx) the splash is held: it stays where it is, behind the header, and goes in the same frame as
// the page draws. Once it has gone it never comes back: a page opened later in the app finds nothing to hold.
//
// Held by its own style, which wins over the page's rule: client/main.html is sent with every page and stays as small as it is.
//
// MIT, no Meteor, no React (scripts/guest-start.test.mjs).
let held = 0

const splash = (doc) => doc?.getElementById?.('sb-boot') ?? null

/** The splash goes for good, unless it is held or the app has drawn nothing yet. */
export function dropSplash(doc = globalThis.document) {
  if (!held && doc?.getElementById?.('react-target')?.childNodes.length) splash(doc)?.remove()
}

/** Whether a page's own code is still on its way (RouteLoading.jsx): there is nothing on it yet. */
export const routeLoading = () => held > 0

/** Keeps the splash on screen. Returns what lets go of it (call it once). */
export function holdSplash(doc = globalThis.document) {
  held += 1
  const boot = splash(doc)
  if (boot) boot.style.display = 'flex'
  return () => {
    held -= 1
    // (one page's code came and the next one inside it is asked for: that one holds it again before the browser paints)
    if (held) return
    if (boot) boot.style.display = ''
    queueMicrotask(() => dropSplash(doc))
  }
}
