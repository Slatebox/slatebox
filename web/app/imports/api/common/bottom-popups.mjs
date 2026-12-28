// One owner for the foot of the screen (owner 2026-12-17, PROD /canvas/4a3f28d306: the architecture bar, a Pro offer
// and the Made with Slatebox mark all showed at once, the offer over the mark and beside the bar). Each popup that sits
// at the bottom of the window asks for its turn here; at most one shows at a time, the highest in BOTTOM_POPUPS, and the
// others wait (mounted, kept as they are) until it goes.
//
// Plain data, no React (scripts/bottom-popups.test.mjs); the store and hook: imports/api/client/bottom-popups.mjs.

/**
 * Highest first:
 *   stopped   the line of a part that broke or could not be fetched (PartStopped.jsx): what the person just asked for
 *             did not come, and the line says so, with Try again
 *   feedback  the Send feedback dialog (FeedbackDialog.jsx), while the person has it open: they asked for it, so every
 *             popup at the foot, the cookie notice too, waits behind it and comes back when it closes
 *   release   the notice of a newer release over a presentation or a course (ReleaseNotice.jsx), which shows there only
 *             when the page needs code it can no longer get: nothing else works properly until the page is loaded again
 *   inHand    somebody is in a crop (PhotoShapes.jsx), Swap (SwapPanel.jsx), Cut out (CutOutDialog.jsx) or a phone's sheet
 *             (stylebar/parts.jsx Sheet): one thing at a time, so everything below waits until they are done, and comes back
 *             as it was, with what was typed in it. It draws nothing here
 *   photos    the photo layer's one small card (PhotoLayer.jsx): how far the person's own photos are, what went wrong with
 *             them, or what they show. They just added them, so a suggestion never lies over it
 *   sizes     a line of a design changed by hand, and its other sizes still say the old one (SizesCard.jsx): it is about the
 *             change they just made
 *   typed     the words of a note whose field was open as the page went away are back, or somebody changed the note since
 *             (TypedWords.jsx): what they typed comes before what an agent did
 *   agentMove an agent changed cards on a board this person has open (AgentBoardMoves.jsx): one quiet line, "Claude
 *             moved 'Book the hill' to Done", with Undo. It goes by itself; what the person did just now comes first
 *   proOffer  the note right after this person's own cancelled or refused Pro checkout (ProNudge.jsx): it answers what
 *             they just did, so nothing below talks over it
 *   barInUse  the bar of what is selected, on a phone, where a card in the corner would lie over it: something on a page of a
 *             design, and anything on a phone held on its side (StyleBar.jsx). It draws nothing here either. The cookie notice
 *             doesn't wait for it (BESIDE)
 *   suggestion a phone's bar in which an agent's waiting changes are kept or discarded (KeepBar.jsx): it asks something about
 *             the slate itself, so what only tells or offers waits. The cookie notice (its own strip) and the Made with mark
 *             (under it) stay beside it (BESIDE)
 *   saveCard  a guest's growth card in the canvas's corner dock (save your work, keep what you made, make it your own,
 *             worked together, bring a teammate: corner-dock.mjs GROWTH_CARDS). Never on arrival, only once they have done
 *             something, so it goes before a cookie notice nobody pressed: behind it, a guest who left the notice alone was never asked
 *             to keep their work
 *   cookie    the cookie notice (CookieNotice.jsx): what a first-time visitor sees first (owner 2026-12-17: the architecture
 *             bar waits until it is answered). It says something, it asks nothing, so it waits for an answer to what the
 *             person just did. Its words stay as they are. Answered, it is gone for good. Hidden by the browser (an ad
 *             blocker), it wants no turn: what comes after it shows.
 *   archBar   the bar on a Living architecture slate anyone with its link opens (ArchitectureViewerBar.jsx), with its
 *             own "Make one for your repo". The server paints it unseen while the cookie notice is unanswered
 *             (arch-bar-shell.mjs), so a first visit never sees both, not even before the app has started.
 *   madeWith  the "Made with Slatebox · Make your own" mark (MadeWithSlatebox.jsx): the quietest, and the bar says the
 *             same thing
 */
export const BOTTOM_POPUPS = Object.freeze(['stopped', 'feedback', 'release', 'inHand', 'photos', 'sizes', 'typed', 'agentMove', 'proOffer', 'barInUse', 'suggestion', 'saveCard', 'cookie', 'archBar', 'madeWith'])

// The cookie notice has a strip of its own under the canvas and never lies over a bar in it. Taken away for the bar, it gave the
// strip back: the canvas grew at each press on something, under the finger.
const BESIDE = Object.freeze({ cookie: ['barInUse', 'suggestion'], madeWith: ['suggestion'] })

/** The popup whose turn it is among those that want one (any list or Set of names), or null. Unknown names never win. */
export function bottomTurn(wanting) {
  const up = new Set(wanting || [])
  return BOTTOM_POPUPS.find((kind) => up.has(kind)) || null
}

/** Whether `kind` may show now, given every popup that wants a turn (itself included or not). */
export function mayShow(kind, wanting) {
  if (!BOTTOM_POPUPS.includes(kind)) return true
  const up = new Set(wanting || [])
  for (const beside of BESIDE[kind] ?? []) up.delete(beside)
  up.add(kind)
  return bottomTurn(up) === kind
}
