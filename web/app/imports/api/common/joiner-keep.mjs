// "Keep what you made here" for people who joined someone else's slate (shared-link sign-up, 2026-12-13). PROD, 7 days to
// 2026-12-13: every one of 120 shared-slate opens was by someone with no account; 6 slates got a second person live; and
// the warmest of them (they typed on someone's slate through an edit link, or worked live beside its owner) were never
// asked to sign up: the viewer, save and together cards all leave them out, and the only offer was a slim "Keep in My
// slates · Dismiss" bar with no reason given. A TEST walk saw nothing else at 60 s.
//
// Now, after real participation and never on arrival, they get a card in the corner dock:
// - edit: their own change on the slate was saved (the server answered canKeep, or they have an account already), and they
//   paused (JOINER_QUIET_MS since the last one). Prompt: the card is there a moment after the first change lands.
// - live: someone else was on the slate with them for JOINER_LIVE_MS (page visible), and they took part (a change, or a pan,
//   zoom or click of their own).
// Keep this slate (where the server lets this visitor keep it: KeepNativeSlate's keepNativeEdit sign-in) puts it in My
// slates with a small celebration, then the save-your-work flow asks for an account (Google, a passkey or email).
// Start your own slate opens /new?ref=shared-join&from=<moment>. Not now (or Escape) puts it away on that slate for good.
//
// Who sees it (joinerCardEligible): Slatebox Cloud; someone with no account or a guest account; who may edit the slate
// (an edit link, a live session with edit rights); never its owner or team; not in an embed or under an overlay.
// Someone who only views gets the viewer card instead (viewer-copy.mjs); the two never show together.
//
// Counted in the growth funnel (growth.mjs JOINER_STEPS): shown, a button pressed (keep or start), put away, the slate
// kept (the guest account the keep made), and a sign-up after any of them (JOINER_SIGNUP_DAYS), each by moment.
// Pure: no Meteor, no React (tested in scripts/joiner-keep.test.mjs).

/** The address source for every way in from a shared slate's page: Start on this card, and the header's Try free. */
export const JOINER_REF = 'shared-join'
/** Why the card showed: a change made through an edit link, or time live beside someone. */
export const JOINER_MOMENTS = Object.freeze(['edit', 'live'])
/** Where a ?ref=shared-join link was pressed: this card (a moment), or the canvas header's Try free. */
export const JOINER_FROMS = Object.freeze([...JOINER_MOMENTS, 'header'])
/** What the card offers: keep this slate in My slates, or start a new one of their own. */
export const JOINER_OFFERS = Object.freeze(['keep', 'start'])
/** After their change, the card waits this long since the last one, so it never lands under their hand. */
export const JOINER_QUIET_MS = 2_000
/** Live: this long with someone else on the slate (page visible), and something of their own done. */
export const JOINER_LIVE_MS = 60_000
export const JOINER_DISMISS_PREFIX = 'slatebox:joiner-keep:dismissed:'
export const joinerDismissKey = (shareId) => JOINER_DISMISS_PREFIX + shareId
/** A keep or a Start waits for a sign-up this long (local storage, JOINER_PENDING_KEY). */
export const JOINER_PENDING_KEY = 'slatebox:joiner-keep:pending'
export const JOINER_SIGNUP_DAYS = 30
/** The event the canvas fires on its person's own change while they have no saved account (markJoinerEdit). */
export const JOINER_EDIT_EVENT = 'sb-joiner-edit'
const DAY = 86_400_000

export const JOINER_WORDS = Object.freeze({
  title: 'Keep what you made here',
  body: 'Save this slate to My slates and come back to it. Free.',
  // live beside someone, nothing to keep yet (or a keep this link no longer allows): a slate of their own
  titleStart: 'Start a slate of your own',
  bodyStart: 'Make one like this and share it the same way. Free, no sign-up needed to try.',
  keep: 'Keep this slate',
  keeping: 'Keeping…',
  kept: 'Saved to My slates',
  keptBody: 'Create a free account so it is there on any device.',
  save: 'Create a free account',
  saveMessage: 'This slate is in My slates. Create a free account to keep it for good.',
  open: 'Open My slates',
  start: 'Start your own slate',
  dismiss: 'Not now',
  failed: 'Could not keep this slate. Try again.',
  gone: 'This invitation can no longer be kept.',
  label: 'Keep this slate in My slates',
})

/** A moment as kept: a known one, else null. */
export const joinerMomentOf = (value) => (typeof value === 'string' && JOINER_MOMENTS.includes(value) ? value : null)
/** A ?from= of a shared-join link as kept: a known one, else null. */
export const joinerFrom = (value) => (typeof value === 'string' && JOINER_FROMS.includes(value) ? value : null)
/** An offer as kept: a known one, else null. */
export const joinerOffer = (value) => (typeof value === 'string' && JOINER_OFFERS.includes(value) ? value : null)

/**
 * Whether the card may show to this person on this slate at all (participation aside: joinerMoment).
 * - cloud: Slatebox Cloud; account: accountKind ('none' | 'loading' | 'guest' | 'member');
 * - loaded: the slate is drawn; overlay: a drawing or page over the canvas; embedded: another site's frame;
 * - isOwner, sameTeam: the person made it or is in its team; editor: the person may edit here;
 * - dismissed: they put the card away on this slate before.
 */
export function joinerCardEligible({ cloud = false, account = 'loading', loaded = false, overlay = false, embedded = false, isOwner = false, sameTeam = false, editor = false, dismissed = false } = {}) {
  if (!cloud || !loaded || overlay || embedded || dismissed) return false
  if (account !== 'none' && account !== 'guest') return false
  return editor === true && !isOwner && !sameTeam
}

/**
 * Whether a card mid-keep or kept stays up (review 2026-12-13): the keep is a sign-in, so while it runs the account reads
 * 'loading' (Meteor.loggingIn) and then 'guest' before its flag arrives, and the eligibility above would take the card
 * away under "Keeping…" and bring it back. It stays while keeping or kept, the account loading or the new guest; a saved
 * account (member) or Not now takes it away.
 */
export function joinerCardStays({ status = 'ready', account = 'loading', dismissed = false } = {}) {
  if (dismissed || (status !== 'keeping' && status !== 'kept')) return false
  return account === 'guest' || account === 'loading' || (status === 'keeping' && account === 'none')
}

/**
 * Which moment has come, or null (not yet).
 * - edits: their own changes on this slate since it opened; saved: the server kept one (or they have an account);
 *   sinceEditMs: since the last one.
 * - liveMs: time someone else was on the slate with them (page visible); interactions: their own pans, zooms or clicks.
 */
export function joinerMoment({ edits = 0, saved = false, sinceEditMs = 0, liveMs = 0, interactions = 0 } = {}) {
  if (edits > 0 && saved && sinceEditMs >= JOINER_QUIET_MS) return 'edit'
  if (liveMs >= JOINER_LIVE_MS && (edits > 0 || interactions > 0)) return 'live'
  return null
}

/** What the card offers now: keep (the server lets this visitor keep the slate), and always start. */
export const joinerOffers = ({ canKeep = false } = {}) => (canKeep ? ['keep', 'start'] : ['start'])

/** The Start your own slate link (and the header's Try free): /new?ref=shared-join&from=<from> (an unknown one: edit). */
export function joinerStartHref(from) {
  return `/new?${new URLSearchParams({ ref: JOINER_REF, from: joinerFrom(from) || 'edit' }).toString()}`
}

// ---- dismissal, per slate ---------------------------------------------------------------------------------------
export function joinerDismissed(shareId, storage = globalThis.localStorage) {
  if (!shareId) return false
  try {
    return Boolean(storage?.getItem(joinerDismissKey(shareId)))
  } catch {
    return false
  }
}

export function dismissJoinerCard(shareId, { storage = globalThis.localStorage, now = Date.now() } = {}) {
  if (!shareId) return
  try {
    storage?.setItem(joinerDismissKey(shareId), new Date(now).toISOString().slice(0, 10))
  } catch {
    /* private mode: put away for this page only */
  }
}

// ---- the sign-up after a keep or a Start ------------------------------------------------------------------------
/** What the browser keeps after a keep or a Start pressed: { moment, offer, at }. */
// moment: edit or live (the card's), or header (the shared slate header's Try free: a Start, never a keep)
const pendingMomentOf = (moment, offer) => (moment === 'header' ? (offer === 'start' ? 'header' : null) : joinerMomentOf(moment))
export const pendingJoiner = (moment, offer, at = 0) => JSON.stringify({ moment: pendingMomentOf(moment, joinerOffer(offer) || 'start') || 'edit', offer: joinerOffer(offer) || 'start', at })

/** A kept pending value read back, while fresh (JOINER_SIGNUP_DAYS): { moment, offer, at }, else null. */
export function readPendingJoiner(value, now = 0) {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : null
    if (!parsed || typeof parsed !== 'object') return null
    const offer = joinerOffer(parsed.offer)
    const moment = pendingMomentOf(parsed.moment, offer)
    const at = Number(parsed.at)
    if (!moment || !offer || !Number.isFinite(at) || at <= 0 || at > now || now - at > JOINER_SIGNUP_DAYS * DAY) return null
    return { moment, offer, at }
  } catch {
    return null
  }
}

/**
 * The shared slate header's Try free pressed (CanvasToolbar): kept like the card's Start, so a sign-up within
 * JOINER_SIGNUP_DAYS is counted as joiner-signup 'header-start' (ViewerCopySignup reads it). r5 walk: the header's
 * sign-ups were counted only when the browser had no earlier source. Private mode: not counted.
 */
export function rememberHeaderStart({ storage = globalThis.localStorage, now = Date.now() } = {}) {
  try {
    storage?.setItem(JOINER_PENDING_KEY, pendingJoiner('header', 'start', now))
  } catch {
    /* private mode: not counted */
  }
}
