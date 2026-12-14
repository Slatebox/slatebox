// "Make your own slate" on a ready-made board nobody has touched (activation P5, 2026-12-14). PROD 2026-12-05..13: a new
// person who got a ready-made first-run board (a job board, or the launch-day "Where Slatebox fits" page) and left it as
// it was had no next step on screen; 4 of 13 new accounts stopped there. So after OWN_SLATE_WAIT_MS on the page (visible)
// with no change of their own, the board's owner gets one small card: Make your own slate (/new?again=1: the start page,
// its prompt focused, where the agent builds a slate from their words). Not now puts it away on that board for good.
// Counted with the starter steps (growth.mjs STARTER_STEPS own-slate-*, kind the board's firstRun key).
// Pure (tested in scripts/shared-link-leftovers.test.mjs), apart from the storage handed in.

export const OWN_SLATE_WAIT_MS = 45_000
export const OWN_SLATE_HREF = '/new?again=1'
export const OWN_SLATE_DISMISS_PREFIX = 'slatebox:own-slate:dismissed:'
export const ownSlateDismissKey = (shareId) => OWN_SLATE_DISMISS_PREFIX + shareId

export const OWN_SLATE_WORDS = Object.freeze({
  title: 'Make one of your own',
  body: 'Say what you need, and the agent builds a slate for you. Free.',
  go: 'Make your own slate',
  dismiss: 'Not now',
  label: 'Make your own slate',
})

/**
 * A ready-made board: a first-run slate the server drew (options.firstRun: a job board or the launch-day page) whose board
 * nobody has changed yet (creative.revision 0 or none) and that no agent change was kept on (nativeConversationRevision 0
 * or none: every kept change raises it, on any visit). A hand edit of a plain page's notes on an earlier visit is not
 * seen here (a pan saves too, so the slate's own revision cannot tell): this visit's change ends it (ownChange.mjs).
 * slate: the slate as loaded.
 */
export function premadeBoard(slate) {
  const firstRun = slate?.options?.firstRun
  if (!firstRun || typeof firstRun !== 'object') return false
  if (Number(slate?.nativeConversationRevision) > 0) return false
  return !(Number(slate?.creative?.revision) > 0)
}

/** The kind the step is counted under: the board's firstRun key ('welcome.ecosystem', a job board's key), or 'board'. */
export function ownSlateKind(firstRun) {
  const key = typeof firstRun?.key === 'string' ? firstRun.key.trim() : ''
  return /^[a-z0-9][a-z0-9._-]{0,39}$/i.test(key) ? key.toLowerCase() : 'board'
}

/**
 * Whether the card may show on this board at all (time aside: ownSlateDue).
 *   premade   premadeBoard(the slate)
 *   isOwner   the person made it (their first-run board)
 *   changed   the person changed something here this visit (a note saved, a card moved, an agent change kept)
 *   loaded    the slate is drawn; overlay: a drawing or page over the canvas; embedded: in another site's frame
 *   dismissed they put it away on this board before
 */
export function ownSlateEligible({ premade = false, isOwner = false, changed = false, loaded = false, overlay = false, embedded = false, dismissed = false } = {}) {
  return Boolean(premade && isOwner && loaded && !changed && !overlay && !embedded && !dismissed)
}

/** Whether they have been on the board long enough (page visible) for the card. */
export const ownSlateDue = ({ visibleMs = 0 } = {}) => visibleMs >= OWN_SLATE_WAIT_MS

export function ownSlateDismissed(shareId, storage = globalThis.localStorage) {
  if (!shareId) return false
  try {
    return Boolean(storage?.getItem(ownSlateDismissKey(shareId)))
  } catch {
    return false
  }
}

export function dismissOwnSlate(shareId, { storage = globalThis.localStorage, now = Date.now() } = {}) {
  if (!shareId) return
  try {
    storage?.setItem(ownSlateDismissKey(shareId), new Date(now).toISOString().slice(0, 10))
  } catch {
    /* private mode: put away for this page only */
  }
}
