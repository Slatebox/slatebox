// "Make your own copy" for people who view someone else's slate (viewer-to-signup, 2026-12-13). Prod, 7 days to
// 2026-12-11: 83 people opened slates made by others, 1 signed up from a shared link, and the save card was shown 0
// times (it shows only on a guest's own slate). So a guest who looks at a shared, public or embedded slate for a while
// (VIEWER_ENGAGE_MS on the canvas, or a pan, zoom or click and a short pause) gets a small card: Make your own copy (one
// click: a guest copy of their own, where the save-your-work flow takes over) and Start a new slate
// (/new?ref=viewer-copy&from=<surface>). Pure: no Meteor, no React (tested in scripts/viewer-copy.test.mjs).
//
// Who sees it (viewerCardShown):
// - Slatebox Cloud only (a self-hosted server's guests are its own company's);
// - someone with no account or a guest account; never a member (they have saved already: the slate menu has Make a copy);
// - only viewing: never the slate's owner, someone in its team, an editor or a commenter (an edit or comment link), and
//   never while the slate is still loading or who is looking is not known yet;
// - not after they put it away on that slate (VIEWER_DISMISS_PREFIX + shareId, kept in the browser).
// Make your own copy is offered only where the server lets a viewer copy (a public slate: slates.copy), and never when the
// owner turned copying off (options.allowCopy false); otherwise the card offers Start a new slate alone.
//
// Counted in the growth funnel (growth.mjs VIEWER_STEPS, source of the Start link: ref=viewer-copy): shown, a button
// pressed (copy or start), put away, a copy made, and a sign-up after any of them (VIEWER_SIGNUP_DAYS), each by surface.

export const VIEWER_COPY_REF = 'viewer-copy'
/**
 * Where the card was seen: an unlisted or invited view link (share), a public slate (public), another site's frame (embed);
 * or the page of a link anyone can open (server/shared-links), one a person made (link) or an agent (agentlink).
 */
export const VIEWER_SURFACES = Object.freeze(['share', 'public', 'embed', 'link', 'agentlink'])
/** What the card offers: a copy of this slate, or a new one of their own. */
export const VIEWER_OFFERS = Object.freeze(['copy', 'start'])
/** Time on the canvas (page visible) before the card shows by itself. */
export const VIEWER_ENGAGE_MS = 20_000
/** After a pan, zoom or click the card waits at least this long since the slate opened… */
export const VIEWER_MIN_MS = 4_000
/** …and this long since the last one, so it never lands under the viewer's hand. */
export const VIEWER_QUIET_MS = 1_500
export const VIEWER_DISMISS_PREFIX = 'slatebox:viewer-copy:dismissed:'
export const viewerDismissKey = (shareId) => VIEWER_DISMISS_PREFIX + shareId
/** A copy made from the card (or Start pressed) waits for a sign-up this long (local storage, VIEWER_PENDING_KEY). */
export const VIEWER_PENDING_KEY = 'slatebox:viewer-copy:pending'
export const VIEWER_SIGNUP_DAYS = 30
/** The address parameter that carries Make your own copy out of an embed into the whole tab: ?viewer-copy=embed. */
export const VIEWER_COPY_PARAM = 'viewer-copy'
const DAY = 86_400_000

export const VIEWER_COPY_WORDS = Object.freeze({
  title: 'Make this slate your own',
  body: 'Copy it and change anything, or start a new one. Free, no sign-up needed to try.',
  // no copy to be had (a view-only link, or copying turned off): a new slate, and nothing that sounds like this one comes along
  titleStart: 'Make a slate of your own',
  bodyStart: 'You start a new slate. Nothing from this one is copied. Free, no sign-up needed to try.',
  copy: 'Make your own copy',
  copying: 'Copying…',
  start: 'Start a new slate',
  dismiss: 'Not now',
  failed: 'This slate could not be copied. Try again, or start a new one.',
  label: 'Make your own copy of this slate',
  labelStart: 'Start a new slate of your own',
})

/**
 * The card's line under its title: who shared the slate (their name as the canvas has it: a saved account's profile name,
 * a guest sharer's name on that slate such as "Teal Otter (guest)"; never a bare placeholder), then what it offers.
 */
export function viewerCardLine({ canCopy = false, sharer = '' } = {}) {
  const name = typeof sharer === 'string' ? sharer.replace(/\s+/g, ' ').trim().slice(0, 80) : ''
  const offer = canCopy ? VIEWER_COPY_WORDS.body : VIEWER_COPY_WORDS.bodyStart
  return name && !/^guest$/i.test(name) ? `Shared by ${name}. ${offer}` : offer
}

/** A surface as kept: a known one, else null. */
export const viewerSurface = (value) => (typeof value === 'string' && VIEWER_SURFACES.includes(value) ? value : null)
/** An offer as kept: a known one, else null. */
export const viewerOffer = (value) => (typeof value === 'string' && VIEWER_OFFERS.includes(value) ? value : null)

/** The surface a viewed slate is: drawn in another site's frame, a public slate, or a shared link. */
export const viewerSurfaceOf = ({ embedded = false, isPublic = false } = {}) => (embedded ? 'embed' : isPublic ? 'public' : 'share')

/**
 * Whether a slate's owner lets people who only view it make their own copy: options.allowCopy, on unless the owner turned
 * it off (slateAccess.setCopy). slates.copy refuses a viewer's copy when it is false; an editor may always copy.
 */
export const copyAllowed = (options) => options?.allowCopy !== false

/** The owner's switch for it, in Share's Public panel (SlateSharing.jsx). */
export const COPY_SWITCH_WORDS = Object.freeze({
  label: 'Anyone can make a copy',
  on: 'People who open this slate can copy it and change their copy. Your slate stays as it is.',
  off: 'Only people who can edit this slate can copy it.',
})

/**
 * Whether the viewer may copy the slate (slates.copy lets anyone copy a public slate whose owner left copying on; a view
 * link alone never). allowCopy: the slate's options.allowCopy.
 */
export const viewerCanCopy = ({ isPublic = false, allowCopy } = {}) => isPublic === true && copyAllowed({ allowCopy })

/**
 * Whether the card may show to this person on this slate at all (engagement aside: viewerEngaged).
 * - cloud: this server is Slatebox Cloud;
 * - account: accountKind ('none' | 'loading' | 'guest' | 'member');
 * - loaded: the slate is drawn; overlay: a drawing or a page laid over the canvas (not a slate to copy);
 * - isOwner, sameTeam: the person made it or is in its team;
 * - editor, commenter: the person may edit or comment here (an edit or comment link, a workshop joined);
 * - dismissed: they put the card away on this slate before.
 */
export function viewerCardEligible({ cloud = false, account = 'loading', loaded = false, overlay = false, isOwner = false, sameTeam = false, editor = false, commenter = false, dismissed = false } = {}) {
  if (!cloud || !loaded || overlay || dismissed) return false
  if (account !== 'none' && account !== 'guest') return false
  return !isOwner && !sameTeam && !editor && !commenter
}

/**
 * Whether the viewer has engaged enough for the card: VIEWER_ENGAGE_MS on the canvas with the page visible, or a pan,
 * zoom or click (interactions) once the slate has been open VIEWER_MIN_MS and VIEWER_QUIET_MS have passed since the last.
 */
export function viewerEngaged({ visibleMs = 0, interactions = 0, sinceInteractionMs = 0 } = {}) {
  if (visibleMs >= VIEWER_ENGAGE_MS) return true
  return interactions > 0 && visibleMs >= VIEWER_MIN_MS && sinceInteractionMs >= VIEWER_QUIET_MS
}

// ---- the dwell step (growth.mjs viewer-engaged) ----------------------------------------------------------------------
// Everyone with no saved account on someone else's slate, card or not: viewers (share, public, embed) and people who
// may edit there (an edit link, a workshop joined: 'edit'). After VIEWER_ENGAGE_MS on the canvas with the page visible.
export const VIEWER_ENGAGED_SURFACES = Object.freeze([...VIEWER_SURFACES, 'edit'])
/** A dwell kind as kept: a known surface or 'edit', else null. */
export const viewerEngagedSurface = (value) => (typeof value === 'string' && VIEWER_ENGAGED_SURFACES.includes(value) ? value : null)
/** The dwell's kind for this person: in another site's frame 'embed', else 'edit' for someone who may edit, else the surface. */
export const viewerEngagedKind = ({ embedded = false, isPublic = false, editor = false } = {}) => (embedded ? 'embed' : editor ? 'edit' : viewerSurfaceOf({ isPublic }))
/** Whether the dwell is counted for this person on this slate (a saved account, its owner or its team never). */
export function viewerDwellCounted({ cloud = false, account = 'loading', loaded = false, overlay = false, isOwner = false, sameTeam = false } = {}) {
  if (!cloud || !loaded || overlay) return false
  if (account !== 'none' && account !== 'guest') return false
  return !isOwner && !sameTeam
}
/** Whether they stayed long enough: VIEWER_ENGAGE_MS with the page visible (a pan or click does not shorten it). */
export const viewerDwelled = ({ visibleMs = 0 } = {}) => visibleMs >= VIEWER_ENGAGE_MS

/** Whether a trusted input is a pan, zoom or click on the canvas (not on the card, a menu or the header). */
export const VIEWER_INPUTS = Object.freeze(['pointerdown', 'wheel', 'touchstart'])
export const isViewerInput = ({ type = '', trusted = false, onCard = false } = {}) => Boolean(trusted) && !onCard && VIEWER_INPUTS.includes(type)

/** The Start a new slate link: /new?ref=viewer-copy&from=<surface> (an unknown surface: share). */
export function viewerStartHref(surface) {
  return `/new?${new URLSearchParams({ ref: VIEWER_COPY_REF, from: viewerSurface(surface) || 'share' }).toString()}`
}

/** From inside an embed, Make your own copy opens the slate in the whole tab, where the copy is made: ?viewer-copy=embed. */
export function viewerCopyHref(shareId, surface = 'embed') {
  return `/canvas/${encodeURIComponent(shareId)}?${new URLSearchParams({ [VIEWER_COPY_PARAM]: viewerSurface(surface) || 'embed' }).toString()}`
}

/** A ?viewer-copy=<surface> address read back: the surface it came from, or null. */
export function viewerCopyAsked(search = '') {
  try {
    return viewerSurface(new URLSearchParams(search).get(VIEWER_COPY_PARAM))
  } catch {
    return null
  }
}

/** The copy's name: the slate's own with (copy), at most 200 characters. */
export const viewerCopyName = (name) => `${String(name || '').trim() || 'Untitled slate'} (copy)`.slice(0, 200)

// ---- dismissal, per slate ---------------------------------------------------------------------------------------
export function viewerDismissed(shareId, storage = globalThis.localStorage) {
  if (!shareId) return false
  try {
    return Boolean(storage?.getItem(viewerDismissKey(shareId)))
  } catch {
    return false
  }
}

export function dismissViewerCard(shareId, { storage = globalThis.localStorage, now = Date.now() } = {}) {
  if (!shareId) return
  try {
    storage?.setItem(viewerDismissKey(shareId), new Date(now).toISOString().slice(0, 10))
  } catch {
    /* private mode: put away for this page only */
  }
}

// ---- the sign-up after a copy or a Start --------------------------------------------------------------------------
/** What the browser keeps after a copy or a Start pressed: { surface, offer, at }. */
export const pendingViewer = (surface, offer, at = 0) => JSON.stringify({ surface: viewerSurface(surface) || 'share', offer: viewerOffer(offer) || 'start', at })

/** A kept pending value read back, while fresh (VIEWER_SIGNUP_DAYS): { surface, offer, at }, else null. */
export function readPendingViewer(value, now = 0) {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : null
    if (!parsed || typeof parsed !== 'object') return null
    const surface = viewerSurface(parsed.surface)
    const offer = viewerOffer(parsed.offer)
    const at = Number(parsed.at)
    if (!surface || !offer || !Number.isFinite(at) || at <= 0 || at > now || now - at > VIEWER_SIGNUP_DAYS * DAY) return null
    return { surface, offer, at }
  } catch {
    return null
  }
}
