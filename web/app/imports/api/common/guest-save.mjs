// A guest asked for something only a member gets (the agent, a generated image): the server's
// refusal ({ error: 'guest', reason }) and what the page does with it. The conversation shows a
// "Save your work" button that opens the registration dialog; once the guest is a member the
// refused request runs again, once. Also the nudge a guest sees on their own slate
// (GuestSaveNudge.jsx): when it shows, and its words. Plain data, shared by server and browser.

export const GUEST_AGENT_REASON = 'Save your work to ask the agent. Your slate comes with you.'
// The registration dialog's line when it opens from a refused request. It promises the request is run, not that
// the agent answers it: on Slatebox Cloud saving brings a few more of today's free agent requests
// (server/metering/agent-allowance.mjs); past those, a new member confirms their email for more, then Pro, a balance
// or an own key, and the run says so in the conversation.
export const SAVE_TO_ASK_MESSAGE = "Save your work and we'll run your request."

/** Whether a method error (or a refusal kept from one) is the guest refusal. */
export const isGuestRefusal = (error) => Boolean(error) && (error.error === 'guest' || error.code === 'guest')

/** Whether the account went from guest to member between two reads of Meteor.user()?.isAnonymous. */
export const savedSince = (wasAnonymous, isAnonymous) => wasAnonymous === true && isAnonymous === false

// ---- the nudge ------------------------------------------------------------------------------
export const NUDGE_NOTES = 5
export const NUDGE_FIRST_RUN_MS = 3 * 60 * 1000
export const NUDGE_SEEN_PREFIX = 'slatebox:guest-save-nudge:'
// the day this browser's guest first opened a slate: a guest back on a later day is welcomed back
export const NUDGE_FIRST_DAY_KEY = 'slatebox:guest-save-nudge:first-day'

export const NUDGE_COPY = Object.freeze({
  title: 'Keep this slate.',
  body: 'As a guest, your slates live in this browser only. Save your work with an email to keep them on every device and invite your team.',
  returningTitle: 'Welcome back.',
  returningBody: "Save your work so your slates aren't tied to this browser.",
  save: 'Save your work',
  later: 'Not now',
})

export const nudgeSeenKey = (shareId) => NUDGE_SEEN_PREFIX + shareId

/** Whether a slate opened with something on it to keep, so the ~3-minute nudge applies (nudgeDue). */
export const opensFilled = ({ firstRun = false, board = false, openNotes = 0 } = {}) => Boolean(firstRun) || Boolean(board) || openNotes > 0

/**
 * Whether the nudge shows now.
 *   guest: the person is a guest; own: the slate is theirs; phone: a phone-sized screen;
 *   covered: the conversation panel (under the canvas) or the Listening UI is in the nudge's place;
 *   seen: this slate's nudge was shown before; notes: notes on the slate now; openNotes: notes when it opened
 *   (a slate that opens with 5 or more shows it once the guest adds one, never on opening);
 *   firstRun: the slate is a first-run board; board: the slate holds a board (a library component's, a workshop's);
 *   openedMs: how long it has been open.
 * A slate that opened with something on it (a first-run board, an example or library copy with notes, a board)
 * also asks after about 3 minutes open: most guests look at what they got and never add a note, so the notes rule
 * alone never reached them. A blank slate asks only at 5 notes (nothing to keep before then).
 */
export function nudgeDue({ guest, own, phone = false, covered = false, seen = false, notes = 0, openNotes = 0, firstRun = false, board = false, openedMs = 0 }) {
  if (!guest || !own || phone || covered || seen) return false
  if (notes >= NUDGE_NOTES && notes > openNotes) return true
  return opensFilled({ firstRun, board, openNotes }) && openedMs >= NUDGE_FIRST_RUN_MS
}

/** The notes of a slate as the page keeps it (the currentSlate atom: the engine's export), comments left out. */
export const slateNoteCount = (slate) => (Array.isArray(slate?.nodes) ? slate.nodes.filter((node) => node && !node.isComment && !node.options?.isComment).length : 0)

/** Whether a guest is back on a later day than the first (days as YYYY-MM-DD). */
export const returningGuest = (firstDay, today) => typeof firstDay === 'string' && typeof today === 'string' && firstDay < today

/** The nudge's heading and body: a returning guest is welcomed back. */
export const nudgeWords = (returning) => (returning
  ? { title: NUDGE_COPY.returningTitle, body: NUDGE_COPY.returningBody }
  : { title: NUDGE_COPY.title, body: NUDGE_COPY.body })
