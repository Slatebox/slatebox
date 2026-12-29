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
export const NUDGE_SEEN_PREFIX = 'slatebox:guest-save-nudge:'

export const NUDGE_COPY = Object.freeze({
  title: 'Keep this slate.',
  save: 'Save your work',
  later: 'Not now',
})

export const nudgeSeenKey = (shareId) => NUDGE_SEEN_PREFIX + shareId

/** Whether a slate opened with something on it (a first-run board, a board, a library or example copy with notes). */
export const opensFilled = ({ firstRun = false, board = false, openNotes = 0 } = {}) => Boolean(firstRun) || Boolean(board) || openNotes > 0

/**
 * Which rule makes the nudge show now, or null (nudgeDue: whether any does).
 *   guest: the person is a guest; own: the slate is theirs; phone: a phone-sized screen (only PHONE_RULES ask there);
 *   covered: the conversation panel (under the canvas) or the Listening UI is in the nudge's place;
 *   seen: this slate's nudge was shown before; notes: notes on the slate now; openNotes: notes when it opened
 *   (a slate that opens with 5 or more shows it once the guest adds one, never on opening);
 *   kept: the guest kept an agent change here; edited: the guest's own change counts now (editCounts);
 *   copied: the slate is the guest's fresh copy of someone else's slate, and has been open a moment or looked at (copiedCounts);
 *   shared: the guest tried to share this slate (SHARE_ATTEMPT_EVENT); leaving: the guest is heading out with something
 *   to keep (leaveCounts: the pointer left the page by its top edge, toward the tabs or the address bar);
 *   returned: the guest came back to a slate of theirs made on an earlier visit (returnCounts);
 *   busy: the guest is mid-drag or typing (quietNow);
 *   session: which showing of this browser session this would be ('first', 'second', or null: none left; sessionShowing).
 * The rule that shows it, in this order:
 *   'kept': the guest just kept an agent change on this slate (agentKeptKey);
 *   'share': the guest just tried to share this slate;
 *   'leave': the guest is leaving with something to keep (save-v2, 2026-12-10);
 *   (a session's second showing: only those three)
 *   'return': the guest came back to a slate of theirs made on an earlier visit, and looked at it a moment (guest-to-signup,
 *   2026-12-16); it may show on a slate where it showed before, once a day;
 *   'copy': the guest just made this slate their own copy from someone else's (ViewerCopyCard) and looked at it a moment;
 *   'edit': the guest made NUDGE_EDITS changes on the slate themselves since it opened (edited: editCounts);
 *   'notes': the slate reached 5 notes.
 * The ~3 minute rule on a slate that opened with something on it ('time') is gone (save-v2, 2026-12-10): on PROD,
 * 2026-12-10 to 13:20Z, the card showed 10 times (5 by the notes or time rule, 3 after a Keep, 2 after an edit) with 0
 * clicks; asking someone who has only looked is the weakest moment. Those guests are asked as they leave instead.
 */
export function nudgeReason({ guest, own, phone = false, covered = false, seen = false, notes = 0, openNotes = 0, kept = false, shared = false, leaving = false, edited = false, copied = false, returned = false, busy = false, session = 'first' }) {
  // never under the guest's hand (busy: a press held, a drag, typing: quietNow), and at most twice a session (sessionShowing)
  if (!guest || !own || covered || busy || !session) return null
  // the guest just kept an agent change on this slate: the moment it became theirs (agentKeptKey). A later meaningful
  // moment: it may show again on a slate where it showed before, once a session (session 'second').
  if (kept) return 'kept'
  // the guest tried to share this slate (opened Share, then closed it): a later meaningful moment too
  if (shared) return 'share'
  // the guest is leaving with something to keep (a change of their own, a Keep, or a filled slate they looked at a while)
  if (leaving && !phone) return 'leave'
  // the guest came back to a slate they made on an earlier visit: they want it, and it still lives only in this browser.
  // The first showing of this visit, once a day per slate (returnAskedKey), even where the card showed on an earlier visit.
  if (returned && session === 'first') return 'return'
  // a second showing in a session waits for one of those moments
  if (session === 'second' || seen) return null
  // the guest just made their own copy of someone else's slate (copiedCounts): it is theirs now, and they have done
  // nothing else yet to be asked about
  if (copied) return 'copy'
  // the guest's own changes: NUDGE_EDITS of them (a note added, moved, linked, written in or taken away: EDIT_EVENTS)
  if (edited) return 'edit'
  // On a phone only those ask (PHONE_RULES): a phone opens slates in view mode, so the notes rule would ask people who
  // are only looking.
  if (phone) return null
  return notes >= NUDGE_NOTES && notes > openNotes ? 'notes' : null
}

// ---- leaving with something to keep (save-v2, 2026-12-10) -----------------------------------------------------
/** A filled slate the guest has looked at this long is something to keep when they leave. */
export const LEAVE_LOOKED_MS = 60 * 1000
/**
 * Whether the guest has something to keep as they leave: a change of their own (edits: editTally's count), an agent
 * change kept, or a slate that opened with something on it (filled: opensFilled) open LEAVE_LOOKED_MS or more.
 */
export const leaveCounts = ({ edits = 0, kept = false, filled = false, openedMs = 0 } = {}) => (
  edits >= 1 || Boolean(kept) || (Boolean(filled) && openedMs >= LEAVE_LOOKED_MS)
)
/**
 * Whether a mouseout is the pointer leaving the page by its top edge (toward the tabs, the address bar, the close
 * button): no element it went to (relatedTarget null) and at or above the top. A wide screen only: phones have no pointer.
 */
export const leavingByTop = ({ related = null, clientY = 1 } = {}) => related === null && Number(clientY) <= 0
/** A pointer out by the top counts this long: a later change does not turn an old way out into leaving now. */
export const LEAVE_FRESH_MS = 3000

// The save card's outcome 'left' (posture 2026-12-11, edges B15): a tab switch hid the page and counted 'left' even when
// the guest came back, overcounting it and losing a later google or passkey outcome on that card. Now the page leaving
// (pagehide) counts at once; hidden counts only once it has stayed hidden LEFT_HIDDEN_MS.
export const LEFT_HIDDEN_MS = 30_000

/** The leave watch: hidden(), shown(), pageHide(), stop(); onLeft() runs once per hide that turned into leaving. */
export function createLeaveWatch({ onLeft, graceMs = LEFT_HIDDEN_MS, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let timer = null
  const cancel = () => { if (timer !== null) clearTimer(timer); timer = null }
  return {
    hidden() {
      if (timer !== null) return
      timer = setTimer(() => { timer = null; onLeft?.() }, graceMs)
    },
    shown: cancel,
    pageHide() { cancel(); onLeft?.() },
    stop: cancel,
  }
}
// counted in the growth funnel as its own moment (growth.mjs PROMPT_MOMENTS)
export const SAVE_ON_LEAVE_MOMENT = 'save-on-leave'
// the slates the leaving rule asked on, in this browser (localStorage): once per slate, not once per page load, so a
// guest back in a new tab on a slate they were already asked about as they left is not asked as they leave again
export const LEAVE_ASKED_PREFIX = 'slatebox:guest-save-leave:'
export const leaveAskedKey = (shareId) => LEAVE_ASKED_PREFIX + shareId

// Phones ask too, on the two rules where the guest made the slate theirs (growth-dirs, 2026-12-06). Phones can create
// and edit slates since 2026-12-03, but the nudge still skipped every phone. Prod, 3 days to 2026-12-06: 15 guest slates,
// 5 first inputs, 1 save nudge shown, 0 sign-ups, with the Show HN audience about to arrive, much of it on phones.
// A share tried (t69, 2026-12-09) asks there too: the guest made the slate theirs enough to hand it on.
// A copy made from the viewer card asks there too (viewer follow-ups, 2026-12-13): the guest pressed a button to make it theirs.
// Coming back to a slate made on an earlier visit asks there too (guest-to-signup, 2026-12-16).
export const PHONE_RULES = Object.freeze(['kept', 'share', 'edit', 'copy', 'return'])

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

/** The notes of a slate as the page keeps it (the currentSlate atom: the engine's export), comments left out. */
export const slateNoteCount = (slate) => (Array.isArray(slate?.nodes) ? slate.nodes.filter((node) => node && !node.isComment && !node.options?.isComment).length : 0)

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
/**
 * Whether the guest's hands are off: no press held (a drag, a resize), none let go and no key pressed in the last
 * TYPING_QUIET_MS. Someone pressing one note after the other is at work: the card would come up under the next press.
 */
export const quietNow = ({ pressed = false, lastKeyAt = 0, lastPressAt = 0, now = 0 } = {}) => {
  const last = Math.max(Number(lastKeyAt) || 0, Number(lastPressAt) || 0)
  return !pressed && !(last > 0 && now - last < TYPING_QUIET_MS)
}

/** This browser session's showings (session storage: a new tab or a later visit starts again). */
export const NUDGE_SESSION_KEY = 'slatebox:guest-save-nudge:session'
/** Which showing of the session the next one would be: 'first', 'second' (after a later moment only), or null. */
export const sessionShowing = (shownCount = 0) => {
  const n = Number(shownCount) || 0
  if (n <= 0) return 'first'
  return n === 1 ? 'second' : null
}

// ---- after a guest copies someone else's slate (viewer follow-ups, 2026-12-13) --------------------------------------
// The TEST walk of the viewer card (growth-1213 walk A): a guest pressed Make your own copy, landed on their own copy, and
// the save card waited for their 2nd own change; it did not show within 30 s. The copy is the moment the slate became
// theirs, so the card asks a few seconds after the copy lands (COPIED_ASK_MS), or right after their first pan, zoom or
// click on it (once they pause), whichever comes first. Same card, same limits: once per slate, a session's first showing
// only (a Not now earlier this session is kept), never over another card or the conversation.
/** The viewer card marks the copy it made (local storage: copiedAt, ms), so the save card knows it is a fresh copy. */
export const VIEWER_COPIED_PREFIX = 'slatebox:viewer-copied:'
export const viewerCopiedKey = (shareId) => VIEWER_COPIED_PREFIX + shareId
/** A copy opened this long after it was made is no longer fresh (a reload soon after still is). */
export const COPIED_FRESH_MS = 10 * 60 * 1000
/** The card asks this long after the copy opened, when the guest has not panned or clicked first. */
export const COPIED_ASK_MS = 10 * 1000
/** Whether a slate opened at openedAt is a fresh copy made at copiedAt (the mark is written just before it opens). */
export const freshCopy = ({ copiedAt = 0, openedAt = 0 } = {}) => (
  Number(copiedAt) > 0 && Number(openedAt) > 0 && openedAt >= copiedAt && openedAt - copiedAt <= COPIED_FRESH_MS
)
/**
 * Whether the copy rule asks now: a fresh copy (freshCopy), settled (EDIT_SETTLE_MS since it opened), and either open
 * COPIED_ASK_MS or panned, zoomed or clicked on since it opened (inputAt) with a pause of EDIT_PAUSE_MS after.
 */
export function copiedCounts({ copiedAt = 0, openedAt = 0, now = 0, inputAt = 0 } = {}) {
  if (!freshCopy({ copiedAt, openedAt }) || now - openedAt < EDIT_SETTLE_MS) return false
  if (now - openedAt >= COPIED_ASK_MS) return true
  return inputAt > openedAt && now - inputAt >= EDIT_PAUSE_MS
}
// counted in the growth funnel as its own moment (growth.mjs PROMPT_MOMENTS)
export const SAVE_AFTER_COPY_MOMENT = 'save-after-copy'

// ---- coming back to a slate made on an earlier visit (guest-to-signup, 2026-12-16) ----------------------------------
// PROD, 7 days to 2026-12-16: 10 guests came back on a later day, 8 of them to slates they had made; none was asked to save
// on the day they came back (the card is once per slate, and a later visit starts with nothing folded). Two of them had
// reopened the folded Save button on their first visit. Coming back is the clearest sign a guest wants the slate, and it
// still lives in that browser only, so the card asks then: a few seconds after the slate opens (RETURN_ASK_MS), or once
// the guest pauses after their first pan, zoom or click, whichever comes first. Once a day per slate, the visit's first
// showing only, never on an empty slate, phones too.
/** A slate made at least this long before it opened now was made on an earlier visit. */
export const RETURN_GAP_MS = 30 * 60 * 1000
/** The card asks this long after the slate opened, when the guest has not panned or clicked first. */
export const RETURN_ASK_MS = 8 * 1000
/** The slates the return rule asked on, in this browser (localStorage: the day), so it asks once a day per slate. */
export const RETURN_ASKED_PREFIX = 'slatebox:guest-save-return:'
export const returnAskedKey = (shareId) => RETURN_ASKED_PREFIX + shareId
/** When a stored slate was made (its created: ms or a Date), in ms; 0 when unknown. */
export const madeAt = (created) => {
  const ms = created instanceof Date ? created.getTime() : Number(created)
  return Number.isFinite(ms) && ms > 0 ? ms : 0
}
/**
 * This visit (the tab's browser session: sessionStorage, kept across reloads) as '<start ms>:<last seen ms>', kept under
 * RETURN_VISIT_KEY. A reload (a new version of the app, or the guest pressing reload) is the same visit, so a slate made
 * earlier in it never counts as coming back. A tab the browser restores after RETURN_GAP_MS or more unseen (a reopened
 * browser) starts a new visit. visitStart answers the visit's start and the value to keep now.
 */
export const RETURN_VISIT_KEY = 'slatebox:guest-save-return:visit'
export const visitStart = (stored, now = Date.now()) => {
  const [start, last] = String(stored ?? '').split(':').map(Number)
  const same = start > 0 && last >= start && last <= now && now - last < RETURN_GAP_MS
  const at = same ? start : now
  return { at, keep: `${at}:${now}` }
}
/**
 * Whether a slate made at createdAt and opened at openedAt was made on an earlier visit: RETURN_GAP_MS or more before
 * this visit started (visitAt: visitStart's at; the open itself when unknown).
 */
export const madeEarlier = ({ createdAt = 0, openedAt = 0, visitAt = 0 } = {}) => {
  const since = Number(visitAt) > 0 ? Math.min(visitAt, openedAt) : openedAt
  return madeAt(createdAt) > 0 && Number(since) > 0 && since - madeAt(createdAt) >= RETURN_GAP_MS
}
/**
 * Whether the return rule asks now: a slate made before this visit (madeEarlier, visitAt) with notes on it, not asked about
 * today (askedDay: the day kept under returnAskedKey; today: this day), settled (EDIT_SETTLE_MS since it opened), and
 * either open RETURN_ASK_MS or panned, zoomed or clicked on since it opened (inputAt) with a pause of EDIT_PAUSE_MS after.
 */
export function returnCounts({ createdAt = 0, openedAt = 0, visitAt = 0, now = 0, inputAt = 0, notes = 0, askedDay = null, today = '' } = {}) {
  if (!madeEarlier({ createdAt, openedAt, visitAt }) || !(notes > 0) || (askedDay && askedDay === today)) return false
  if (now - openedAt < EDIT_SETTLE_MS) return false
  if (now - openedAt >= RETURN_ASK_MS) return true
  return inputAt > openedAt && now - inputAt >= EDIT_PAUSE_MS
}
// counted in the growth funnel as its own moment (growth.mjs PROMPT_MOMENTS)
export const SAVE_ON_RETURN_MOMENT = 'save-on-return'

/** The guest tried to share their slate (SlateSharing: Share opened, then closed): said to the nudge on the page. */
export const SHARE_ATTEMPT_EVENT = 'slatebox:guest-share-attempt'
// counted in the growth funnel as its own moment (growth.mjs PROMPT_MOMENTS)
export const SAVE_AFTER_SHARE_MOMENT = 'save-after-share'

/** The ways the card saves in one step: Google (where this server set it up) and a passkey (where browser and server can). */
export const ONE_CLICK_OFFERS = Object.freeze(['google', 'passkey'])
/** The card's buttons and fixed words. Plain, honest, no prices: saving is free. */
export const ONE_CLICK_COPY = Object.freeze({
  google: 'Continue with Google',
  passkey: 'Save with a passkey',
  passkeyEmail: 'Email for your account',
  passkeyGo: 'Create passkey',
  passkeyWaiting: 'Waiting for your passkey…',
  more: 'More ways',
  later: 'Not now',
  footnote: 'Free. Your slate comes with you.',
})

// ---- the card's words (save-v2, 2026-12-10) ---------------------------------------------------------------------
// v2.17.15's card said the same general line at every moment ("Keep this slate. Free, one click." / "Right now it lives
// in this browser only...") and was shown 10 times with 0 clicks. Now it names the guest's slate and says what saving
// does for them at that moment: the agent's work kept, their changes, the people they share with, leaving.
export const TITLE_MAX = 32
/** The slate's name as the card says it: trimmed, one line, at most TITLE_MAX characters (an ellipsis past it), or ''. */
export function cardSlateName(name) {
  const clean = String(name ?? '').replace(/\s+/g, ' ').trim()
  if (!clean || /^untitled/i.test(clean)) return ''
  return clean.length > TITLE_MAX ? `${clean.slice(0, TITLE_MAX - 1).trimEnd()}…` : clean
}
/**
 * The card's heading and body. reason: the rule that showed it (nudgeReason). name: the slate's name (options.name).
 * phone: a phone-sized screen (the other device is then a laptop). allowance: the meter's summary after a Keep
 * (meter.agentAllowance: tier, perDay, savedPerDay), or null where there is no meter: the more-requests line is said
 * only when the meter says saving brings more today. notes: notes on the slate (the notes rule).
 */
export function saveCardWords({ reason = null, name = '', phone = false, allowance = null, notes = 0 } = {}) {
  const shown = cardSlateName(name)
  const title = shown ? `Keep \u201c${shown}\u201d` : 'Keep this slate'
  const other = phone ? 'your laptop' : 'your phone'
  const now = allowance?.tier === 'guest' && !allowance.paused && Number.isInteger(allowance.perDay) ? allowance.perDay : null
  const saved = Number.isInteger(allowance?.savedPerDay) ? allowance.savedPerDay : null
  const more = reason === 'kept' && now !== null && saved !== null && saved > now ? ` You'll also get ${saved} agent requests a day instead of ${now}.` : ''
  const bodies = {
    kept: `The agent's work is yours now, but only in this browser. Save it to open it on ${other} and invite your team.`,
    edit: `Your changes live in this browser only. Save to open this slate on ${other} and invite your team.`,
    share: 'Save so the people you invite always see your latest, and the link stays yours.',
    copy: `This copy is yours, but only in this browser. Save it to open it on ${other} and invite your team.`,
    leave: `Before you go: guest slates live in this browser only. Save it now and pick it up on ${other}.`,
    return: `Welcome back. This slate still lives in this browser only. Save it to open it on ${other} and invite your team.`,
    notes: `${notes > 0 ? `${notes} notes and counting. ` : ''}Save to open this slate on ${other} and invite your team.`,
  }
  return { title, body: (bodies[reason] || `Right now it lives in this browser only. Save it to open it on ${other} and invite your team.`) + more }
}

// ---- on screen (save-v2, 2026-12-10) -----------------------------------------------------------------------------
/**
 * The card takes no press for this long after it appears, so a click meant for the canvas, aimed as it slid in, never
 * lands on Not now or a sign-in by accident.
 */
export const SAVE_CARD_ARM_MS = 600
/**
 * On screen this long with no pointer over it and no focus in it: ignored. It folds into a small Save button in the same
 * corner (the outcome 'ignored'), out of the way, and the guest can open it again. Not now folds it the same way.
 */
export const SAVE_CARD_IGNORE_MS = 45 * 1000

// ---- the card on a phone (phone-save-card, 2026-12-17) -----------------------------------------------------------
// r31/r32 walks at 390x844: the full card (heading, two lines, two buttons, footnote, two links) was 312x305, 29% of the
// screen, over the middle of the canvas the guest had just made. On a phone it is one short line, the one-step save
// (Google, else a passkey, else Save your work), a small More ways and an X: no taller than PHONE_CARD_MAX_SHARE of the
// screen, in the corner dock above Undo/Redo (never over the toolbar), and out of the way while a note is in hand.
/** The most of a phone screen's height the card may take (its line, its buttons and its padding). */
export const PHONE_CARD_MAX_SHARE = 0.12
/** A finger's least size for each control on the phone card, either way (px). */
export const PHONE_TARGET_PX = 44
/** How far down a finger drags the phone card before letting go puts it away, as the X does (px). */
export const SWIPE_DISMISS_PX = 48
/** Whether a drag that ended (dx, dy in px, down is positive) puts the phone card away: far enough, and mostly down. */
export const swipeDismisses = ({ dx = 0, dy = 0 } = {}) =>
  Number.isFinite(dx) && Number.isFinite(dy) && dy >= SWIPE_DISMISS_PX && dy > 2 * Math.abs(dx)
/**
 * A note in hand on a phone, where the phone card would lie over it: one of the note bar's sheets open (the text
 * editor, colors: they fill the screen's foot), a text box focused (the keyboard is up), or a note selected with its bar
 * (StyleBar's anchor, drawn beside the note) within NOTE_REACH_PX of the card's place, the band of PHONE_CARD_MAX_SHARE
 * of the screen above the corner dock's foot. The phone card steps aside meanwhile (not shown, not counted), so it never
 * lies over the note being changed or its bar, and comes back when the note is put down. A note selected elsewhere on
 * the screen (right after + Add, it is) is left alone: the card is not in its way.
 */
export const NOTE_SHEET_SELECTOR = '.sb-sheet'
export const NOTE_BAR_SELECTOR = '.sb-style-anchor'
/** How far from its bar a selected note reaches (px): a phone note is about this tall. */
export const NOTE_REACH_PX = 96
const TEXT_FOCUS = 'textarea, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"])'
export function noteInHand(doc = globalThis.document, view = doc?.defaultView) {
  try {
    if (doc?.querySelector?.(NOTE_SHEET_SELECTOR)) return true
    const active = doc?.activeElement
    if (active?.matches?.(TEXT_FOCUS) && !active.closest?.('[data-guest-save-nudge]')) return true
    const bars = [...(doc?.querySelectorAll?.(NOTE_BAR_SELECTOR) ?? [])]
    if (!bars.length) return false
    const dock = doc.querySelector?.('[data-corner-dock]')?.getBoundingClientRect?.()
    // (its share is of a screen held upright: on its side the card is as tall, the screen half as high)
    const height = Math.max(Number(view?.innerHeight) || 0, Number(view?.innerWidth) || 0)
    // where the card would be is not known: out of its way
    if (!dock || !height || !(dock.bottom > 0)) return true
    const top = dock.bottom - height * PHONE_CARD_MAX_SHARE
    return bars.some((bar) => {
      const r = bar.getBoundingClientRect?.()
      if (!r || (r.width === 0 && r.height === 0)) return false
      return r.top - NOTE_REACH_PX < dock.bottom && r.bottom + NOTE_REACH_PX > top
    })
  } catch {
    return false
  }
}

/**
 * A save started from the card (Google: a popup, or a redirect and back; a passkey: in place), kept for this tab until
 * the account is a member, so the page can count it completed from the nudge (growth.prompt stage converted). Stale
 * after SAVE_PENDING_MS (a sign-in abandoned and finished much later by other means is not the nudge's).
 */
export const SAVE_PENDING_KEY = 'slatebox:guest-save-nudge:pending'
export const SAVE_PENDING_MS = 30 * 60 * 1000
// screen: the card's screen ('phone' or 'wide'), so the save's end is counted beside the card it came from (save-card-method)
export const pendingSave = (moment, offer, at = 0, screen = 'wide') => JSON.stringify({ moment, offer, at, screen })
/** A kept pending save read back ({ moment, offer, screen }), or null: unknown, stale or not one the card makes. */
export function readPendingSave(value, now = 0) {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : null
    if (!parsed || !ONE_CLICK_OFFERS.includes(parsed.offer) || typeof parsed.moment !== 'string' || !parsed.moment) return null
    if (!(parsed.at > 0) || now - parsed.at > SAVE_PENDING_MS || now < parsed.at) return null
    return { moment: parsed.moment, offer: parsed.offer, screen: parsed.screen === 'phone' ? 'phone' : 'wide' }
  } catch {
    return null
  }
}

// ---- how a way to save from the card ended (save-card-converts, 2026-12-16) -----------------------------------------
// PROD, 7 days to 2026-12-16: the card was seen 14 times (save-card-shown); one guest pressed Continue with Google 3.5 s
// after it showed (after a Keep) and no account came of it, and nothing said where it stopped. Each way now says how it
// ended (growth.mjs save-card-method): emailed, closed, failed or done.
/**
 * More ways (the Save your work dialog) opened from the card, kept for this tab (session storage) until the dialog closes:
 * done when the account is a member by then, closed when it is still a guest. Stale after SAVE_PENDING_MS.
 */
export const SAVE_MORE_KEY = 'slatebox:guest-save-nudge:more'
export const moreSave = (at = 0, screen = 'wide') => JSON.stringify({ at, screen })
/** A kept More ways read back ({ screen }), or null: unknown or stale. */
export function readMoreSave(value, now = 0) {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : null
    if (!parsed || !(parsed.at > 0) || now - parsed.at > SAVE_PENDING_MS || now < parsed.at) return null
    return { screen: parsed.screen === 'phone' ? 'phone' : 'wide' }
  } catch {
    return null
  }
}
/** How a sign-in with Google ended without an account: 'closed' (the window closed or cancelled) or 'failed'. */
export const googleEnd = (error) => {
  const said = String((typeof error?.reason === 'string' && error.reason) || error?.message || '')
  return error?.errorType === 'Accounts.LoginCancelledError' || /No matching login attempt found|cancel|closed/i.test(said) ? 'closed' : 'failed'
}
/** How the device's passkey prompt ended without an account: 'closed' (dismissed, timed out, aborted) or 'failed'. */
export const passkeyEnd = (error) => (['AbortError', 'NotAllowedError'].includes(error?.name) || error?.code === 'ERROR_CEREMONY_ABORTED' ? 'closed' : 'failed')

// Counted in the growth funnel as prompt moments (growth.mjs PROMPT_MOMENTS): shown, clicked (sign-up), converted. Before
// tick 41 only the nudge after a Keep was counted, so whether any other guest ever saw it could not be told.
export const SAVE_AFTER_EDIT_MOMENT = 'save-after-edit'
// the nudge's other rule: 5 notes (before save-v2, also about 3 minutes on a slate that opened with something on it)
export const SAVE_NUDGE_MOMENT = 'save-nudge'
/** The growth moment a nudge reason is counted as. */
export const nudgeMoment = (reason) => {
  if (reason === 'kept') return SAVE_AFTER_KEEP_MOMENT
  if (reason === 'edit') return SAVE_AFTER_EDIT_MOMENT
  if (reason === 'share') return SAVE_AFTER_SHARE_MOMENT
  if (reason === 'leave') return SAVE_ON_LEAVE_MOMENT
  if (reason === 'copy') return SAVE_AFTER_COPY_MOMENT
  if (reason === 'return') return SAVE_ON_RETURN_MOMENT
  return reason === 'notes' ? SAVE_NUDGE_MOMENT : null
}
