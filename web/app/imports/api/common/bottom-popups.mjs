// One owner for the foot of the screen (owner 2026-12-17, PROD /canvas/4a3f28d306: the architecture bar, a Pro offer
// and the Made with Slatebox mark all showed at once, the offer over the mark and beside the bar). Each popup that sits
// at the bottom of the window asks for its turn here; at most one shows at a time, the highest in BOTTOM_POPUPS, and the
// others wait (mounted, kept as they are) until it goes.
//
// Plain data, no React (scripts/bottom-popups.test.mjs); the store and hook: imports/api/client/bottom-popups.mjs.

/**
 * Highest first:
 *   proOffer  the note right after this person's own cancelled or refused Pro checkout (ProNudge.jsx): it answers what
 *             they just did, so nothing else talks over it
 *   saveCard  a guest's growth card in the canvas's corner dock (save your work, keep what you made, make it your own,
 *             worked together, bring a teammate: corner-dock.mjs GROWTH_CARDS)
 *   archBar   the bar on a Living architecture slate anyone with its link opens (ArchitectureViewerBar.jsx), with its
 *             own "Make one for your repo"
 *   cookie    the cookie notice (CookieNotice.jsx): it only says what cookies do, so it waits for the others; while it
 *             waits it keeps its room at the foot (hidden, not gone), so nothing above it moves when it shows (review
 *             2026-12-17: a first visit saw it beside the architecture bar)
 *   madeWith  the "Made with Slatebox · Make your own" mark (MadeWithSlatebox.jsx): the quietest, and the bar says the
 *             same thing
 */
export const BOTTOM_POPUPS = Object.freeze(['proOffer', 'saveCard', 'archBar', 'cookie', 'madeWith'])

/** The popup whose turn it is among those that want one (any list or Set of names), or null. Unknown names never win. */
export function bottomTurn(wanting) {
  const up = new Set(wanting || [])
  return BOTTOM_POPUPS.find((kind) => up.has(kind)) || null
}

/** Whether `kind` may show now, given every popup that wants a turn (itself included or not). */
export function mayShow(kind, wanting) {
  if (!BOTTOM_POPUPS.includes(kind)) return true
  const up = new Set(wanting || [])
  up.add(kind)
  return bottomTurn(up) === kind
}
