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
 * Which rule makes the nudge show now, or null (nudgeDue: whether any does).
 *   guest: the person is a guest; own: the slate is theirs; phone: a phone-sized screen (only 'kept' and 'edit' ask there);
 *   covered: the conversation panel (under the canvas) or the Listening UI is in the nudge's place;
 *   seen: this slate's nudge was shown before; notes: notes on the slate now; openNotes: notes when it opened
 *   (a slate that opens with 5 or more shows it once the guest adds one, never on opening);
 *   firstRun: the slate is a first-run board; board: the slate holds a board (a library component's, a workshop's);
 *   openedMs: how long it has been open.
 * A slate that opened with something on it (a first-run board, an example or library copy with notes, a board)
 * also asks after about 3 minutes open: most guests look at what they got and never add a note, so the notes rule
 * alone never reached them. A blank slate asks only at 5 notes (nothing to keep before then).
 *   kept: the guest kept an agent change here; edited: the guest's own change counts now (editCounts).
 * The rule that shows it, in this order:
 *   'kept': the guest just kept an agent change on this slate (agentKeptKey);
 *   'edit': the guest changed something on the slate themselves since it opened (edited: editCounts);
 *   'notes': the slate reached 5 notes; 'time': a slate that opened with something on it has been open about 3 minutes.
 */
export function nudgeReason({ guest, own, phone = false, covered = false, seen = false, notes = 0, openNotes = 0, firstRun = false, board = false, openedMs = 0, kept = false, edited = false }) {
  if (!guest || !own || covered || seen) return null
  // the guest just kept an agent change on this slate: the moment it became theirs (agentKeptKey)
  if (kept) return 'kept'
  // the guest's own first change: a note added, moved, linked, written in or taken away (EDIT_EVENTS)
  if (edited) return 'edit'
  // On a phone only those two ask (PHONE_RULES): a phone opens slates in view mode, so the notes and time rules would
  // ask people who are only looking.
  if (phone) return null
  if (notes >= NUDGE_NOTES && notes > openNotes) return 'notes'
  return opensFilled({ firstRun, board, openNotes }) && openedMs >= NUDGE_FIRST_RUN_MS ? 'time' : null
}

// Phones ask too, on the two rules where the guest made the slate theirs (growth-dirs, 2026-12-06). Phones can create
// and edit slates since 2026-12-03, but the nudge still skipped every phone. Prod, 3 days to 2026-12-06: 15 guest slates,
// 5 first inputs, 1 save nudge shown, 0 sign-ups, with the Show HN audience about to arrive, much of it on phones.
export const PHONE_RULES = Object.freeze(['kept', 'edit'])

/** Whether the nudge shows now (nudgeReason, any rule). */
export function nudgeDue(state) {
  return nudgeReason(state) !== null
}

// ---- after a guest keeps an agent change (growth tick 24, 2026-12-01) --------------------------------------
// Prod, 24h to 2026-12-02: every guest who reached the agent did so on a library board (the agent ran its example by
// itself), and none of them saved. The nudge waited ~3 minutes; the moment a guest presses Keep changes on an agent
// change is when the slate has become theirs, so the nudge asks then (once per slate, the same card, never for a member,
// on a phone or over the conversation). The conversations mark the Keep (markAgentKept in GuestSaveNudge.jsx); a page
// reload after a Keep keeps the mark (local storage).
export const AGENT_KEPT_PREFIX = 'slatebox:agent-kept:'
export const AGENT_KEPT_EVENT = 'slatebox:agent-kept'
export const agentKeptKey = (shareId) => AGENT_KEPT_PREFIX + shareId
// counted in the growth funnel as a prompt moment (growth.mjs PROMPT_MOMENTS): shown, clicked (sign-up), converted
export const SAVE_AFTER_KEEP_MOMENT = 'save-after-keep'

/**
 * The nudge's words right after a Keep. allowance: the meter's summary for this guest (meter.agentAllowance: tier,
 * perDay, savedPerDay), or null where there is no meter (a self-hosted server) or it could not tell. The more-requests
 * line is said only when the meter says saving brings more today; otherwise no number and no "free" (self-host copy never
 * talks about payment).
 */
export function keptWords(allowance = null) {
  const now = allowance?.tier === 'guest' && !allowance.paused && Number.isInteger(allowance.perDay) ? allowance.perDay : null
  const saved = Number.isInteger(allowance?.savedPerDay) ? allowance.savedPerDay : null
  if (now !== null && saved !== null && saved > now) {
    return { title: NUDGE_COPY.title, body: `Save your work (free) and this slate stays yours on every device. You'll also get ${saved} agent requests a day instead of ${now}.` }
  }
  return { title: NUDGE_COPY.title, body: 'Save your work to keep this slate on every device and invite your team.' }
}

/** The notes of a slate as the page keeps it (the currentSlate atom: the engine's export), comments left out. */
export const slateNoteCount = (slate) => (Array.isArray(slate?.nodes) ? slate.nodes.filter((node) => node && !node.isComment && !node.options?.isComment).length : 0)

/** Whether a guest is back on a later day than the first (days as YYYY-MM-DD). */
export const returningGuest = (firstDay, today) => typeof firstDay === 'string' && typeof today === 'string' && firstDay < today

// the nudge's words right after the guest's own first change (growth tick 41, below)
export const EDIT_BODY = 'Your change is kept in this browser only. Save your work to keep this slate on every device and invite your team.'

/** The nudge's heading and body: right after the guest's own first change, its words; a returning guest is welcomed back. */
export const nudgeWords = (returning, edited = false) => {
  if (edited) return { title: NUDGE_COPY.title, body: EDIT_BODY }
  return returning
    ? { title: NUDGE_COPY.returningTitle, body: NUDGE_COPY.returningBody }
    : { title: NUDGE_COPY.title, body: NUDGE_COPY.body }
}

// ---- after a guest's own first change (growth tick 41, 2026-12-04) ---------------------------------------
// Prod, guests made in the 7 days to 2026-12-04: 126 guests, 96 made a slate (69 of the 98 slates were library copies),
// and 93 of those 98 slates were never changed after they were made. The 5 that were changed are the guests most likely
// to keep their work, and none of the nudge's rules asked them: a blank slate waited for 5 notes, a filled one for about 3
// minutes. The nudge now also asks right after the guest's own first change, once the change has settled. Only the
// person's own edits count (EDIT_EVENTS, from the canvas's own change events, Canvas.jsx markGuestEdit): a slate settling
// as it opens (EDIT_SETTLE_MS) and an agent's preview do not.
export const GUEST_EDIT_EVENT = 'slatebox:guest-edit'
/** The canvas's change events that are the person's own edit (the engine's onSlateChanged package types). */
export const EDIT_EVENTS = Object.freeze([
  'onNodeAdded', 'onNodeDeleted', 'onNodeTextChanged', 'onNodesMove', 'onNodeResized', 'onNodeLinkAdded', 'onNodeLinkRemoved',
  'onNodeColorChanged', 'onNodeShapeChanged',
])
export const isPersonEdit = (type) => typeof type === 'string' && EDIT_EVENTS.includes(type)
/** Changes in the first seconds after a slate opens are it settling (layout, fitting), not the guest. */
export const EDIT_SETTLE_MS = 3000
/** The nudge waits this long after the change, so it shows as the guest pauses, not under their hand. */
export const EDIT_PAUSE_MS = 1500
/** Whether the guest's own change counts now: made after the slate settled, and EDIT_PAUSE_MS ago. */
export const editCounts = ({ openedAt = 0, editedAt = 0, now = 0 } = {}) => (
  editedAt > 0 && editedAt >= openedAt + EDIT_SETTLE_MS && now - editedAt >= EDIT_PAUSE_MS
)

// Counted in the growth funnel as prompt moments (growth.mjs PROMPT_MOMENTS): shown, clicked (sign-up), converted. Before
// tick 41 only the nudge after a Keep was counted, so whether any other guest ever saw it could not be told.
export const SAVE_AFTER_EDIT_MOMENT = 'save-after-edit'
// the nudge's other rules: 5 notes, or about 3 minutes on a slate that opened with something on it
export const SAVE_NUDGE_MOMENT = 'save-nudge'
/** The growth moment a nudge reason is counted as. */
export const nudgeMoment = (reason) => {
  if (reason === 'kept') return SAVE_AFTER_KEEP_MOMENT
  if (reason === 'edit') return SAVE_AFTER_EDIT_MOMENT
  return reason === 'notes' || reason === 'time' ? SAVE_NUDGE_MOMENT : null
}
