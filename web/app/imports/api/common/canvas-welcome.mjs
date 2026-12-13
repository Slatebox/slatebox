// The canvas's "Welcome to Slatebox!" (Canvas.jsx loadSlate) for someone opening a slate shared with them.
// Review 2026-12-06 (public Living architecture slates): a signed-out visitor saw it again on every drill
// through the architecture. Now:
//   - never on a drill (a step in or out of a linked slate here: the history entry carries fromShareId);
//   - a visitor with no account sees it at most once: remembered in localStorage and in the session
//     (either one is enough, so private mode or blocked storage still keeps it to once per visit).
// Shared-link sign-up (2026-12-13): it is no longer a dialog. It was an `await confirmService.show(...)` that every
// first-time opener had to press OK on, before the live room was even joined (a TEST walk: the owner's avatar showed only
// after OK), and it covered the viewer card, which armed under its backdrop. Its only content was "you can view this".
// Now it is one line at the top of the canvas (SharedArrivalLine.jsx: role status, read out once, gone after
// ARRIVAL_LINE_MS) and the room is joined at once. On a phone it is not shown at all: the view-mode banner there already
// says what the visitor can do, so the phone has one layer, not two.
// Pure, apart from the storages handed in.

export const WELCOME_SEEN_KEY = 'sb-canvas-welcome-seen'

const has = (storage) => {
  try {
    return Boolean(storage?.getItem?.(WELCOME_SEEN_KEY))
  } catch {
    return false
  }
}

/** window.localStorage or window.sessionStorage, or null where reading it throws (blocked storage). */
export function browserStorage(name) {
  try {
    return typeof window !== 'undefined' ? window[name] ?? null : null
  } catch {
    return null
  }
}

/** Whether this arrival came from a drill (Canvas.jsx openSlate navigates with { fromShareId }). */
export function arrivedByDrill(state) {
  return Boolean(state && typeof state === 'object' && typeof state.fromShareId === 'string' && state.fromShareId)
}

/**
 * Whether the welcome shows on this arrival.
 *   signedIn  an account (a guest without one counts as signed out)
 *   drilled   arrivedByDrill(the route's state)
 *   local, session  localStorage and sessionStorage (or null when blocked)
 */
export function welcomeDue({ signedIn = false, drilled = false, local = null, session = null } = {}) {
  if (drilled) return false
  if (signedIn) return true
  return !has(local) && !has(session)
}

/** Remember that this visitor saw it (both storages; either may be blocked). */
export function markWelcomeSeen({ local = null, session = null } = {}) {
  [local, session].forEach((storage) => {
    try {
      storage?.setItem?.(WELCOME_SEEN_KEY, '1')
    } catch {
      /* storage blocked: the other one still keeps it */
    }
  })
}

// The line a shared link's visitor reads (launch walk 2026-12-07: a second guest on an HN visitor's edit link read
// "You have full access to this slate by Guest."). Plain words for what they can do; the sharer's name only when it is
// a real name, never a guest's placeholder.
const CAN = { 'full': 'You can edit this slate', 'comment-only': 'You can view and comment on this slate', 'read-only': 'You can view this slate' }
export function sharedWelcomeLine({ verb = '', owner = '' } = {}) {
  const can = CAN[verb] ?? 'You can open this slate'
  const name = typeof owner === 'string' ? owner.trim() : ''
  return name && !/^guest$/i.test(name) ? `${can}, shared by ${name}.` : `${can}.`
}

/** How long the arrival line stays before it goes by itself (a close button takes it away sooner). */
export const ARRIVAL_LINE_MS = 6_000

/** Whether the arrival line is drawn: never on a phone (its view-mode banner says the same, one layer instead of two). */
export const arrivalLineShows = ({ phone = false } = {}) => !phone
