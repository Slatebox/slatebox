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
 *   shared: the guest tried to share this slate (SHARE_ATTEMPT_EVENT); busy: the guest is mid-drag or typing (quietNow);
 *   session: which showing of this browser session this would be ('first', 'second', or null: none left; sessionShowing).
 * The rule that shows it, in this order:
 *   'kept': the guest just kept an agent change on this slate (agentKeptKey);
 *   'share': the guest just tried to share this slate;
 *   (a session's second showing: only those two)
 *   'edit': the guest made NUDGE_EDITS changes on the slate themselves since it opened (edited: editCounts);
 *   'notes': the slate reached 5 notes; 'time': a slate that opened with something on it has been open about 3 minutes.
 */
export function nudgeReason({ guest, own, phone = false, covered = false, seen = false, notes = 0, openNotes = 0, firstRun = false, board = false, openedMs = 0, kept = false, shared = false, edited = false, busy = false, session = 'first' }) {
  // never under the guest's hand (busy: a press held, a drag, typing: quietNow), and at most twice a session (sessionShowing)
  if (!guest || !own || covered || busy || !session) return null
  // the guest just kept an agent change on this slate: the moment it became theirs (agentKeptKey). A later meaningful
  // moment: it may show again on a slate where it showed before, once a session (session 'second').
  if (kept) return 'kept'
  // the guest tried to share this slate (opened Share, then closed it): a later meaningful moment too
  if (shared) return 'share'
  // a second showing in a session waits for one of those two moments
  if (session === 'second' || seen) return null
  // the guest's own changes: NUDGE_EDITS of them (a note added, moved, linked, written in or taken away: EDIT_EVENTS)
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
// A share tried (t69, 2026-12-09) asks there too: the guest made the slate theirs enough to hand it on.
export const PHONE_RULES = Object.freeze(['kept', 'share', 'edit'])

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
/**
 * Whether the guest's own changes count now: NUDGE_EDITS of them made after the slate settled (edits: editTally), the
 * last EDIT_PAUSE_MS ago.
 */
export const editCounts = ({ openedAt = 0, editedAt = 0, now = 0, edits = 0 } = {}) => (
  edits >= NUDGE_EDITS && editedAt > 0 && editedAt >= openedAt + EDIT_SETTLE_MS && now - editedAt >= EDIT_PAUSE_MS
)

// ---- one-click save (growth t69, 2026-12-09) ----------------------------------------------------------------------
// Prod, 2026-12-09 (launch day): 3 real sign-ups, all with Google or a passkey; 0 from the save nudge (shown 13 times,
// clicked once, then dropped in the sign-up dialog). The nudge asked 1.5 s after the guest's first change, often under
// their hand, and its one button opened a form. Now the card carries Continue with Google and Save with a passkey
// itself, asks after the guest's 2nd own change (once they pause: never mid-drag or while typing), and at most once a
// browser session, plus once more after a later meaningful moment (an agent change kept, a share tried).
/** The guest's own changes before the nudge asks (the 2nd: one change is often a slip or a try). */
export const NUDGE_EDITS = 2
/** Changes this close together are one change (a drag's moves, a word's letters, a note added then written in). */
export const EDIT_GROUP_MS = 2000
/**
 * The guest's own changes so far on the slate open now: { count, lastAt }. at: when this change was made. A change
 * while the slate settles does not count; one within EDIT_GROUP_MS of the last is the same change (its time moves on).
 */
export function editTally(tally = { count: 0, lastAt: 0 }, at = 0, openedAt = 0) {
  const prev = { count: Number(tally?.count) || 0, lastAt: Number(tally?.lastAt) || 0 }
  if (!(at > 0) || at < openedAt + EDIT_SETTLE_MS) return prev
  if (prev.lastAt > 0 && at - prev.lastAt < EDIT_GROUP_MS) return { count: Math.max(prev.count, 1), lastAt: at }
  return { count: prev.count + 1, lastAt: at }
}

/** A key pressed this recently means the guest is typing (in a note, the conversation, a field): the card waits. */
export const TYPING_QUIET_MS = 2500
/** Whether the guest's hands are off: no press held (a drag, a resize) and no key pressed in the last TYPING_QUIET_MS. */
export const quietNow = ({ pressed = false, lastKeyAt = 0, now = 0 } = {}) => !pressed && !(lastKeyAt > 0 && now - lastKeyAt < TYPING_QUIET_MS)

/** This browser session's showings (session storage: a new tab or a later visit starts again). */
export const NUDGE_SESSION_KEY = 'slatebox:guest-save-nudge:session'
/** Which showing of the session the next one would be: 'first', 'second' (after a later moment only), or null. */
export const sessionShowing = (shownCount = 0) => {
  const n = Number(shownCount) || 0
  if (n <= 0) return 'first'
  return n === 1 ? 'second' : null
}

/** The guest tried to share their slate (SlateSharing: Share opened, then closed): said to the nudge on the page. */
export const SHARE_ATTEMPT_EVENT = 'slatebox:guest-share-attempt'
// counted in the growth funnel as its own moment (growth.mjs PROMPT_MOMENTS)
export const SAVE_AFTER_SHARE_MOMENT = 'save-after-share'

/** The ways the card saves in one step: Google (where this server set it up) and a passkey (where browser and server can). */
export const ONE_CLICK_OFFERS = Object.freeze(['google', 'passkey'])
/**
 * The card's words when it can save in one step. allowance: as keptWords (after a Keep, what saving brings today).
 * reason: the rule that showed it. Plain, honest, no prices: saving is free.
 */
export const ONE_CLICK_COPY = Object.freeze({
  title: 'Keep this slate. Free, one click.',
  body: 'Right now it lives in this browser only. Save it to open it on any device and invite your team.',
  share: 'Save it so this slate and the links you share stay yours.',
  google: 'Continue with Google',
  passkey: 'Save with a passkey',
  passkeyEmail: 'Email for your account',
  passkeyGo: 'Create passkey',
  passkeyWaiting: 'Waiting for your passkey…',
  more: 'More ways',
  later: 'Not now',
})
export function oneClickWords({ reason = null, allowance = null } = {}) {
  const now = allowance?.tier === 'guest' && !allowance.paused && Number.isInteger(allowance.perDay) ? allowance.perDay : null
  const saved = Number.isInteger(allowance?.savedPerDay) ? allowance.savedPerDay : null
  const more = reason === 'kept' && now !== null && saved !== null && saved > now ? ` You'll also get ${saved} agent requests a day instead of ${now}.` : ''
  return { title: ONE_CLICK_COPY.title, body: (reason === 'share' ? ONE_CLICK_COPY.share : ONE_CLICK_COPY.body) + more }
}

/**
 * A save started from the card (Google: a popup, or a redirect and back; a passkey: in place), kept for this tab until
 * the account is a member, so the page can count it completed from the nudge (growth.prompt stage converted). Stale
 * after SAVE_PENDING_MS (a sign-in abandoned and finished much later by other means is not the nudge's).
 */
export const SAVE_PENDING_KEY = 'slatebox:guest-save-nudge:pending'
export const SAVE_PENDING_MS = 30 * 60 * 1000
export const pendingSave = (moment, offer, at = 0) => JSON.stringify({ moment, offer, at })
/** A kept pending save read back ({ moment, offer }), or null: unknown, stale or not one the card makes. */
export function readPendingSave(value, now = 0) {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : null
    if (!parsed || !ONE_CLICK_OFFERS.includes(parsed.offer) || typeof parsed.moment !== 'string' || !parsed.moment) return null
    if (!(parsed.at > 0) || now - parsed.at > SAVE_PENDING_MS || now < parsed.at) return null
    return { moment: parsed.moment, offer: parsed.offer }
  } catch {
    return null
  }
}

// Counted in the growth funnel as prompt moments (growth.mjs PROMPT_MOMENTS): shown, clicked (sign-up), converted. Before
// tick 41 only the nudge after a Keep was counted, so whether any other guest ever saw it could not be told.
export const SAVE_AFTER_EDIT_MOMENT = 'save-after-edit'
// the nudge's other rules: 5 notes, or about 3 minutes on a slate that opened with something on it
export const SAVE_NUDGE_MOMENT = 'save-nudge'
/** The growth moment a nudge reason is counted as. */
export const nudgeMoment = (reason) => {
  if (reason === 'kept') return SAVE_AFTER_KEEP_MOMENT
  if (reason === 'edit') return SAVE_AFTER_EDIT_MOMENT
  if (reason === 'share') return SAVE_AFTER_SHARE_MOMENT
  return reason === 'notes' || reason === 'time' ? SAVE_NUDGE_MOMENT : null
}
